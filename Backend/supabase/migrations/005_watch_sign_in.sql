-- ============================================================================
-- 005_watch_sign_in.sql
--
-- Signing a watch in with a code. Run once in the Supabase SQL editor.
-- Safe to re-run.
--
-- The watch keeps a secret (a PKCE verifier) and shows a short code. On the
-- website the person types the code and signs in with Google; the sign-in code
-- Google's round trip produces is left here for the watch to collect. That code
-- is useless without the secret, which only the watch has.
-- ============================================================================

begin;

create table if not exists public.watch_pairings (
  code       text primary key,
  challenge  text not null unique,
  auth_code  text,
  expires_at timestamptz not null default now() + interval '10 minutes'
);
-- No policies: the table is only reachable through the functions below.
alter table public.watch_pairings enable row level security;
revoke all on public.watch_pairings from anon, authenticated;

create or replace function public.create_watch_pairing(p_challenge text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- no 0/O, 1/I/L or U: the code is read off a small screen
  v_alphabet constant text := 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
  v_random   bytea := uuid_send(gen_random_uuid());
  v_code     text := '';
  i          int;
begin
  delete from public.watch_pairings where expires_at < now() or challenge = p_challenge;
  if (select count(*) from public.watch_pairings) >= 500 then
    raise exception 'Too many sign-ins at once' using errcode = '53400';
  end if;
  -- the first six and last two bytes of a random UUID are fully random
  foreach i in array array[0, 1, 2, 3, 4, 5, 14, 15] loop
    v_code := v_code || substr(v_alphabet, get_byte(v_random, i) % length(v_alphabet) + 1, 1);
  end loop;
  insert into public.watch_pairings (code, challenge) values (v_code, p_challenge);
  return v_code;
end;
$$;

create or replace function public.watch_pairing_challenge(p_code text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select challenge from public.watch_pairings
   where code = p_code and auth_code is null and expires_at > now();
$$;

create or replace function public.approve_watch_pairing(p_code text, p_auth_code text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.watch_pairings set auth_code = p_auth_code
   where code = p_code and auth_code is null and expires_at > now();
  return found;
end;
$$;

-- Called by the watch until it is approved. Hands the sign-in code over once.
create or replace function public.claim_watch_pairing(p_verifier text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_challenge text := translate(rtrim(encode(sha256(convert_to(p_verifier, 'UTF8')), 'base64'), '='), '+/', '-_');
  v_row       public.watch_pairings;
begin
  select * into v_row from public.watch_pairings
   where challenge = v_challenge and expires_at > now() for update;
  if not found then
    return jsonb_build_object('status', 'expired');
  end if;
  if v_row.auth_code is null then
    return jsonb_build_object('status', 'waiting');
  end if;
  delete from public.watch_pairings where code = v_row.code;
  return jsonb_build_object('status', 'approved', 'authCode', v_row.auth_code);
end;
$$;

revoke all on function public.create_watch_pairing(text)        from public;
revoke all on function public.watch_pairing_challenge(text)     from public;
revoke all on function public.approve_watch_pairing(text, text) from public;
revoke all on function public.claim_watch_pairing(text)         from public;
grant execute on function public.create_watch_pairing(text)        to anon, authenticated;
grant execute on function public.watch_pairing_challenge(text)     to anon, authenticated;
grant execute on function public.approve_watch_pairing(text, text) to anon, authenticated;
grant execute on function public.claim_watch_pairing(text)         to anon, authenticated;

commit;
