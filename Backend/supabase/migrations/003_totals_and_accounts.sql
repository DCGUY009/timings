-- ============================================================================
-- 003_totals_and_accounts.sql
--
-- Run once in the Supabase SQL editor, after 002_stability.sql. Safe to re-run.
-- The site and API also work before it is run; these features switch on after it.
--
--   1. Steps measured in reps may have no rest between sets.
--   2. history_summary(): all-time totals, so Progress is right beyond the
--      newest sessions the app loads.
--   3. delete_account(): lets people delete their own account.
-- ============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. save_routine: same as 002, except for the shortest allowed `duration`
-- ---------------------------------------------------------------------------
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
    -- for reps this is the rest between sets, which may be none
    greatest(
      case when e.value->>'stepFormat' = 'reps' then 0 else 1 end,
      round((e.value->>'duration')::numeric)
    )::int,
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

-- ---------------------------------------------------------------------------
-- 2. All-time totals. Days are counted in the caller's time zone.
-- ---------------------------------------------------------------------------
create index if not exists idx_session_history_user_created
  on public.session_history (user_id, created_at desc);

create or replace function public.history_summary(p_tz text default 'UTC')
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with mine as (
    select duration_minutes, (created_at at time zone p_tz)::date as day
      from session_history
     where user_id = auth.uid()
  ),
  days as (
    select distinct day from mine
  ),
  runs as ( -- consecutive days share the same (day - row number)
    select min(day) as first_day, max(day) as last_day, count(*)::int as length
      from (select day, day - (row_number() over (order by day))::int as run from days) d
     group by run
  )
  select jsonb_build_object(
    'sessions',   (select count(*) from mine),
    'minutes',    (select coalesce(sum(duration_minutes), 0) from mine),
    'bestStreak', (select coalesce(max(length), 0) from runs),
    'latestRun',  (select jsonb_build_object('start', first_day, 'end', last_day) from runs order by last_day desc limit 1)
  );
$$;

-- ---------------------------------------------------------------------------
-- 3. Account deletion. Runs with the owner's rights because people cannot
--    touch auth.users themselves; it only ever deletes the caller. Everything
--    else goes with it (profiles and their children cascade).
-- ---------------------------------------------------------------------------
create or replace function public.delete_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

revoke all on function public.save_routine(jsonb)    from public, anon;
revoke all on function public.history_summary(text)  from public, anon;
revoke all on function public.delete_account()       from public, anon;
grant execute on function public.save_routine(jsonb)   to authenticated;
grant execute on function public.history_summary(text) to authenticated;
grant execute on function public.delete_account()      to authenticated;

commit;
