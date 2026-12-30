-- ============================================================================
-- 004_push.sql
--
-- Step alerts while the phone sleeps, and practice reminders. Run once in the
-- Supabase SQL editor, after 003. Safe to re-run. DEPLOYMENT.md explains the
-- two secrets and the API settings it needs; until they are set nothing is sent
-- and the app hides reminders.
--
-- How it works: every 10 seconds pg_cron collects what is due and posts it to
-- the API, which signs and sends it. The API needs no access to this data.
-- ============================================================================

create extension if not exists pg_cron;
create extension if not exists pg_net;

begin;

-- ---------------------------------------------------------------------------
-- 1. Devices that may be notified
-- ---------------------------------------------------------------------------
create table if not exists public.push_subscriptions (
  endpoint     text primary key,
  user_id      uuid not null references public.profiles(id) on delete cascade,
  p256dh       text not null,
  auth         text not null,
  last_seen_at timestamptz not null default now()
);
create index if not exists idx_push_subscriptions_user on public.push_subscriptions(user_id);
alter table public.push_subscriptions enable row level security;

drop policy if exists "Users manage their own devices" on public.push_subscriptions;
create policy "Users manage their own devices" on public.push_subscriptions
  for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- A shared phone keeps its endpoint when someone else logs in, so the newest
-- login takes it over. That needs the owner's rights to remove the old row.
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id <> auth.uid();
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth)
  on conflict (endpoint) do update
    set p256dh = excluded.p256dh, auth = excluded.auth, last_seen_at = now();
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Alerts for the routine that is running right now
-- ---------------------------------------------------------------------------
create table if not exists public.routine_alerts (
  id       bigint generated always as identity primary key,
  user_id  uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null references public.push_subscriptions(endpoint) on delete cascade,
  send_at  timestamptz not null,
  title    text not null,
  body     text not null,
  url      text not null
);
create index if not exists idx_routine_alerts_send_at on public.routine_alerts(send_at);
create index if not exists idx_routine_alerts_endpoint on public.routine_alerts(endpoint);
alter table public.routine_alerts enable row level security;

drop policy if exists "Users manage their own alerts" on public.routine_alerts;
create policy "Users manage their own alerts" on public.routine_alerts
  for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Replaces every waiting alert of one device. An empty list cancels them.
-- Times are "milliseconds from now", so a wrong clock on the phone is harmless.
create or replace function public.set_routine_alerts(p_endpoint text, p_url text, p_alerts jsonb)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  delete from routine_alerts where endpoint = p_endpoint and user_id = auth.uid();
  insert into routine_alerts (user_id, endpoint, send_at, title, body, url)
  select auth.uid(), p_endpoint, now() + make_interval(secs => (e->>'inMs')::numeric / 1000), e->>'title', e->>'body', p_url
    from jsonb_array_elements(p_alerts) as e
   where exists (select 1 from push_subscriptions where endpoint = p_endpoint and user_id = auth.uid())
   limit 200;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Reminders: one per routine
-- ---------------------------------------------------------------------------
create table if not exists public.reminders (
  user_id      uuid not null references public.profiles(id) on delete cascade,
  routine_id   text not null, -- may be a built-in routine, which has no row
  routine_name text not null,
  days         smallint[] not null check (cardinality(days) between 1 and 7 and days <@ array[1,2,3,4,5,6,7]::smallint[]), -- 1 = Monday
  at           time not null,
  tz           text not null,
  next_at      timestamptz not null,
  primary key (user_id, routine_id)
);
create index if not exists idx_reminders_next_at on public.reminders(next_at);
alter table public.reminders enable row level security;

drop policy if exists "Users manage their own reminders" on public.reminders;
create policy "Users manage their own reminders" on public.reminders
  for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- The next matching local time after p_after. Working in local time and
-- converting last keeps 7:00 at 7:00 when the clocks change.
create or replace function public.next_reminder_at(p_days smallint[], p_at time, p_tz text, p_after timestamptz)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select min(t.at)
    from generate_series(0, 7) as n
    cross join lateral (select (p_after at time zone p_tz)::date + n as day) as d
    cross join lateral (select (d.day + p_at) at time zone p_tz as at) as t
   where extract(isodow from d.day)::smallint = any (p_days) and t.at > p_after;
$$;

create or replace function public.set_reminder_next_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.next_at := public.next_reminder_at(new.days, new.at, new.tz, now());
  return new;
end;
$$;

drop trigger if exists on_reminder_saved on public.reminders;
create trigger on_reminder_saved
  before insert or update of days, at, tz on public.reminders
  for each row execute function public.set_reminder_next_at();

create or replace function public.delete_routine_reminder()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  delete from public.reminders where user_id = old.user_id and routine_id = old.id;
  return old;
end;
$$;

drop trigger if exists on_routine_deleted on public.routines;
create trigger on_routine_deleted
  after delete on public.routines
  for each row execute function public.delete_routine_reminder();

-- "Delete all data" now includes reminders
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

  delete from reminders where user_id = v_uid;
  delete from routines where user_id = v_uid;
  delete from global_checklist_items where user_id = v_uid;
  delete from session_history where user_id = v_uid;
  update profiles set streak_days = 0 where id = v_uid;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Sending. Runs from cron only.
-- ---------------------------------------------------------------------------
create or replace function public.dispatch_push()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url      text;
  v_secret   text;
  v_messages jsonb;
begin
  select decrypted_secret into v_url    from vault.decrypted_secrets where name = 'timings_push_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'timings_push_secret';
  if v_url is null or v_secret is null then
    return 0;
  end if;

  with due_alerts as (
    -- A little ahead: the API holds each one until its exact time.
    delete from public.routine_alerts where send_at <= now() + interval '10 seconds'
    returning endpoint, send_at, title, body, url
  ),
  due_reminders as (
    update public.reminders r
       set next_at = public.next_reminder_at(r.days, r.at, r.tz, now())
      from public.reminders o -- the row before the update
     where o.user_id = r.user_id and o.routine_id = r.routine_id and r.next_at <= now()
    returning r.user_id, r.routine_id, r.routine_name, o.next_at as was_due
  ),
  messages as (
    select s.endpoint, s.p256dh, s.auth, a.send_at, 'alert' as kind, a.title, a.body, a.url
      from due_alerts a
      join public.push_subscriptions s using (endpoint)
     where a.send_at > now() - interval '30 seconds' -- too late to be useful
    union all
    select s.endpoint, s.p256dh, s.auth, now(), 'reminder',
           coalesce(own.name, d.routine_name), 'Time to practice.', '/routines/' || d.routine_id || '/run'
      from due_reminders d
      join public.push_subscriptions s using (user_id)
      left join public.routines own on own.id = d.routine_id and own.user_id = d.user_id
     where d.was_due > now() - interval '1 hour'
  )
  select jsonb_agg(jsonb_build_object(
           'subscription', jsonb_build_object('endpoint', endpoint, 'keys', jsonb_build_object('p256dh', p256dh, 'auth', auth)),
           'sendAt', send_at, 'kind', kind, 'title', title, 'body', body, 'url', url))
    into v_messages
    from messages;

  if v_messages is null then
    return 0;
  end if;
  perform net.http_post(
    url := v_url,
    body := jsonb_build_object('messages', v_messages),
    headers := jsonb_build_object('content-type', 'application/json', 'authorization', 'Bearer ' || v_secret),
    timeout_milliseconds := 25000
  );
  return jsonb_array_length(v_messages);
end;
$$;

revoke all on function public.dispatch_push()                           from public, anon, authenticated;
revoke all on function public.save_push_subscription(text, text, text)  from public, anon;
revoke all on function public.set_routine_alerts(text, text, jsonb)     from public, anon;
revoke all on function public.reset_workspace()                         from public, anon;
grant execute on function public.save_push_subscription(text, text, text) to authenticated;
grant execute on function public.set_routine_alerts(text, text, jsonb)    to authenticated;
grant execute on function public.reset_workspace()                        to authenticated;

commit;

-- ---------------------------------------------------------------------------
-- 5. Schedules (scheduling the same name again replaces it)
-- ---------------------------------------------------------------------------
select cron.schedule('timings-push', '10 seconds', 'select public.dispatch_push()');
select cron.schedule('timings-push-cleanup', '17 3 * * *', $$
  delete from public.push_subscriptions where last_seen_at < now() - interval '90 days';
  delete from cron.job_run_details where end_time < now() - interval '1 day'
    and jobid in (select jobid from cron.job where jobname like 'timings-%');
$$);
