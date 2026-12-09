-- ============================================================================
-- 002_stability.sql
--
-- Run this ONCE in the Supabase SQL editor on the existing production project
-- (after 001_initial_schema.sql, which is already applied). It is written to be
-- safe to re-run.
--
-- What it fixes:
--   1. Step / checklist ids were globally unique primary keys. The built-in
--      templates ship fixed ids ('smk-1', ...), so only the FIRST user who saved
--      a template (voice recording, metronome toggle) could ever save it; every
--      other user got "Error saving routine". Keys are now scoped per routine.
--   2. Saved copies of built-in templates now carry `template_id` instead of
--      re-using the template id as their own primary key.
--   3. Voice recordings move out of a base64 text column (multi-MB rows loaded
--      on every page load) into Supabase Storage (`step-audio` bucket).
--   4. Saving / deleting / logging / resetting become single transactional
--      functions, so a failure half-way can no longer wipe a routine's steps.
--   5. Profile trigger hardened (no crash on users without e-mail, no duplicate
--      insert error) and missing profiles are back-filled.
-- ============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. Scope child primary keys to their routine
-- ---------------------------------------------------------------------------
alter table public.routine_steps drop constraint if exists routine_steps_pkey;
alter table public.routine_steps add constraint routine_steps_pkey primary key (routine_id, id);

alter table public.routine_checklist_items drop constraint if exists routine_checklist_items_pkey;
alter table public.routine_checklist_items add constraint routine_checklist_items_pkey primary key (routine_id, id);

-- Server-side id defaults (the API also generates ids, this is a safety net)
alter table public.routines alter column id set default gen_random_uuid()::text;
alter table public.global_checklist_items alter column id set default gen_random_uuid()::text;
alter table public.session_history alter column id set default gen_random_uuid()::text;

-- ---------------------------------------------------------------------------
-- 2. Link user copies of built-in templates
-- ---------------------------------------------------------------------------
alter table public.routines add column if not exists template_id text;

create unique index if not exists routines_user_template_uidx
  on public.routines (user_id, template_id)
  where template_id is not null;

-- Rows that were saved with the template id as their own id
update public.routines
set template_id = id
where template_id is null
  and id in (
    'shambhavi-mahamudra-kriya', 'deep-work-block', 'sunrise-activation',
    'kettlebell-hiit', 'morning-stretching'
  );

-- Older seeded copies that only match a template by name (newest one wins)
with templates(template_id, template_name) as (
  values
    ('shambhavi-mahamudra-kriya', 'shambhavi mahamudra kriya'),
    ('deep-work-block',           'deep work block'),
    ('sunrise-activation',        'sunrise activation'),
    ('kettlebell-hiit',           'kettlebell hiit'),
    ('morning-stretching',        'morning stretching')
),
candidates as (
  select distinct on (r.user_id, t.template_id) r.id, t.template_id
  from public.routines r
  join templates t on lower(trim(r.name)) = t.template_name
  where r.template_id is null
    and not exists (
      select 1 from public.routines x
      where x.user_id = r.user_id and x.template_id = t.template_id
    )
  order by r.user_id, t.template_id, r.updated_at desc
)
update public.routines r
set template_id = c.template_id
from candidates c
where r.id = c.id;

-- ---------------------------------------------------------------------------
-- 3. Voice recordings in Supabase Storage
-- ---------------------------------------------------------------------------
alter table public.routine_steps add column if not exists audio_path text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'step-audio', 'step-audio', false, 52428800,
  array['audio/wav', 'audio/x-wav', 'audio/wave', 'audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/mp4']
)
on conflict (id) do nothing;

-- Each user may only touch objects inside the folder named after their user id
drop policy if exists "step-audio: owner can read"   on storage.objects;
drop policy if exists "step-audio: owner can upload" on storage.objects;
drop policy if exists "step-audio: owner can update" on storage.objects;
drop policy if exists "step-audio: owner can delete" on storage.objects;

create policy "step-audio: owner can read" on storage.objects
  for select to authenticated
  using (bucket_id = 'step-audio' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "step-audio: owner can upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'step-audio' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "step-audio: owner can update" on storage.objects
  for update to authenticated
  using (bucket_id = 'step-audio' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "step-audio: owner can delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'step-audio' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------------------------------------------------------------------------
-- 4. Profiles: allow an empty e-mail for sign-in providers that have none
-- ---------------------------------------------------------------------------
alter table public.profiles alter column email set default '';

-- ---------------------------------------------------------------------------
-- 5. Transactional functions (SECURITY INVOKER => RLS still applies)
-- ---------------------------------------------------------------------------

-- Save (create or replace) a routine together with its steps and checklist.
-- Returns storage paths that are no longer referenced so the API can delete them.
create or replace function public.save_routine(p_routine jsonb)
returns table (orphaned_audio_path text)
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_uid     uuid := auth.uid();
  v_id      text := p_routine->>'id';
  v_old     text[];
  v_legacy  jsonb;
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  if v_id is null or length(v_id) = 0 then
    raise exception 'Routine id is required' using errcode = '22023';
  end if;

  insert into routines (id, user_id, template_id, name, description, category, last_executed, ticking_sound_enabled)
  values (
    v_id,
    v_uid,
    nullif(p_routine->>'templateId', ''),
    p_routine->>'name',
    p_routine->>'description',
    p_routine->>'category',
    nullif(p_routine->>'lastExecuted', ''),
    coalesce((p_routine->>'tickingSoundEnabled')::boolean, true)
  )
  on conflict (id) do update set
    template_id           = excluded.template_id,
    name                  = excluded.name,
    description           = excluded.description,
    category              = excluded.category,
    last_executed         = coalesce(excluded.last_executed, routines.last_executed),
    ticking_sound_enabled = excluded.ticking_sound_enabled;

  -- Remember current audio so we can (a) report orphans and (b) keep legacy
  -- base64 audio for steps the client did not touch.
  select coalesce(array_agg(audio_path), '{}')
    into v_old
    from routine_steps
   where routine_id = v_id and audio_path is not null;

  select coalesce(jsonb_object_agg(id, audio_base64), '{}'::jsonb)
    into v_legacy
    from routine_steps
   where routine_id = v_id and audio_base64 is not null;

  delete from routine_steps where routine_id = v_id;

  insert into routine_steps (
    id, routine_id, name, description, duration, cue, type, position,
    step_format, sets, reps, rep_pace, audio_path, audio_base64
  )
  select
    e.value->>'id',
    v_id,
    e.value->>'name',
    e.value->>'description',
    greatest(1, round((e.value->>'duration')::numeric))::int,
    e.value->>'cue',
    e.value->>'type',
    (e.ord - 1)::int,
    coalesce(e.value->>'stepFormat', 'duration'),
    greatest(1, coalesce(round((e.value->>'sets')::numeric)::int, 1)),
    greatest(1, coalesce(round((e.value->>'reps')::numeric)::int, 1)),
    coalesce((e.value->>'repPace')::numeric, 3.0),
    nullif(e.value->>'audioPath', ''),
    case
      when nullif(e.value->>'audioPath', '') is null
       and coalesce((e.value->>'keepLegacyAudio')::boolean, false)
      then v_legacy->>(e.value->>'id')
    end
  from jsonb_array_elements(coalesce(p_routine->'steps', '[]'::jsonb)) with ordinality as e(value, ord);

  delete from routine_checklist_items where routine_id = v_id;

  insert into routine_checklist_items (id, routine_id, label, checked, position)
  select
    e.value->>'id',
    v_id,
    e.value->>'label',
    coalesce((e.value->>'checked')::boolean, false),
    (e.ord - 1)::int
  from jsonb_array_elements(coalesce(p_routine->'checklist', '[]'::jsonb)) with ordinality as e(value, ord);

  return query
    select p
      from unnest(v_old) as p
     where not exists (
       select 1 from routine_steps s where s.routine_id = v_id and s.audio_path = p
     );
end;
$$;

-- Delete a routine (steps & checklist cascade). Returns its audio paths.
create or replace function public.delete_routine(p_id text)
returns table (orphaned_audio_path text)
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;

  return query
    select s.audio_path
      from routine_steps s
      join routines r on r.id = s.routine_id
     where r.id = p_id and r.user_id = v_uid and s.audio_path is not null;

  delete from routines where id = p_id and user_id = v_uid;
end;
$$;

-- Record a finished session and stamp the routine's last execution.
-- Idempotent on the session id so client retries never create duplicates.
create or replace function public.log_session(p_session jsonb)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;

  insert into session_history (id, user_id, routine_name, timestamp, duration_minutes, completion_rate, created_at)
  values (
    p_session->>'id',
    v_uid,
    p_session->>'routineName',
    p_session->>'timestamp',
    (p_session->>'durationMinutes')::int,
    (p_session->>'completionRate')::int,
    coalesce((p_session->>'completedAt')::timestamptz, now())
  )
  on conflict (id) do nothing;

  if nullif(p_session->>'routineId', '') is not null then
    update routines
       set last_executed = coalesce((p_session->>'completedAt'), now()::text)
     where id = p_session->>'routineId' and user_id = v_uid;
  end if;
end;
$$;

-- Wipe all of the caller's data (profile itself is kept).
create or replace function public.reset_workspace()
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;

  delete from routines where user_id = v_uid;
  delete from global_checklist_items where user_id = v_uid;
  delete from session_history where user_id = v_uid;
  update profiles set streak_days = 0 where id = v_uid;
end;
$$;

revoke all on function public.save_routine(jsonb)  from public, anon;
revoke all on function public.delete_routine(text) from public, anon;
revoke all on function public.log_session(jsonb)   from public, anon;
revoke all on function public.reset_workspace()    from public, anon;
grant execute on function public.save_routine(jsonb)  to authenticated;
grant execute on function public.delete_routine(text) to authenticated;
grant execute on function public.log_session(jsonb)   to authenticated;
grant execute on function public.reset_workspace()    to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Harden the new-user trigger and back-fill missing profiles
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, name, email, is_pro, streak_days, avatar_id)
  values (
    new.id,
    coalesce(
      nullif(new.raw_user_meta_data->>'name', ''),
      nullif(new.raw_user_meta_data->>'full_name', ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'Conductor'
    ),
    coalesce(new.email, ''),
    false,
    0,
    'avatar-1'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

insert into public.profiles (id, name, email)
select
  u.id,
  coalesce(
    nullif(u.raw_user_meta_data->>'name', ''),
    nullif(u.raw_user_meta_data->>'full_name', ''),
    nullif(split_part(coalesce(u.email, ''), '@', 1), ''),
    'Conductor'
  ),
  coalesce(u.email, '')
from auth.users u
left join public.profiles p on p.id = u.id
where p.id is null;

commit;
