-- Consume the invite when the address is proved, not when a code is asked for.
--
-- GoTrue creates the auth user the moment the first six-digit code is
-- requested, so the trigger so far consumed an invite use and made a profile
-- for every address anyone typed into the signup form. A slip of a finger and a
-- single-use code was spent on a mailbox nobody reads, with a member on the map
-- who never arrived.
--
-- The insert now only judges whether the signup may proceed; the account is
-- made when `email_confirmed_at` first turns from null into a time, which is
-- what a successful verifyOtp does. The judgement is made again there, under a
-- lock, because the last slot may have gone to someone else while the mail sat
-- unread — and GoTrue hands the raised message to the client, so the verify
-- screen can say so in German.

-- The gate both halves of a signup run through: the insert to refuse early, the
-- confirmation to refuse again. Only the second goes on to consume the row, so
-- only the second locks it.
create or replace function public.signup_invite(p_meta jsonb, p_lock boolean)
returns public.invite_codes
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_code text := nullif(trim(p_meta ->> 'invite_code'), '');
  v_terms text := p_meta ->> 'terms_accepted';
  v_invite public.invite_codes%rowtype;
begin
  if v_code is null then
    raise exception 'invite_code_required' using errcode = 'check_violation';
  end if;

  if v_terms is distinct from 'true' then
    raise exception 'terms_required' using errcode = 'check_violation';
  end if;

  if p_lock then
    select * into v_invite from public.invite_codes where code = v_code::citext for update;
  else
    select * into v_invite from public.invite_codes where code = v_code::citext;
  end if;

  if not found then
    raise exception 'invite_code_invalid' using errcode = 'check_violation';
  end if;
  if v_invite.expires_at is not null and v_invite.expires_at <= now() then
    raise exception 'invite_code_expired' using errcode = 'check_violation';
  end if;
  if v_invite.uses >= v_invite.max_uses then
    raise exception 'invite_code_exhausted' using errcode = 'check_violation';
  end if;

  return v_invite;
end;
$$;

revoke all on function public.signup_invite(jsonb, boolean) from public, anon, authenticated;

-- Everything a proved address earns: one invite use, an account, a profile.
create or replace function public.admit_user(p_id uuid, p_meta jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_invite public.invite_codes%rowtype;
begin
  -- An address can be confirmed more than once (an email change, a row fixed by
  -- hand). The invite was already paid for the first time.
  if exists (select 1 from public.accounts where id = p_id) then
    return;
  end if;

  v_invite := public.signup_invite(p_meta, true);

  update public.invite_codes set uses = uses + 1 where id = v_invite.id;

  insert into public.accounts (id, invite_code_id, terms_accepted_at)
  values (p_id, v_invite.id, now());

  -- The name is collected by the profile wizard (M1), not at signup: the
  -- address and the invite are all an account needs to exist.
  insert into public.profiles (id, name)
  values (p_id, nullif(trim(p_meta ->> 'name'), ''));
end;
$$;

revoke all on function public.admit_user(uuid, jsonb) from public, anon, authenticated;

-- Judge only. The exception still rolls the auth user back, so a signup the
-- database refuses never existed; what it no longer does is spend anything on a
-- signup that may never be finished.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  perform public.signup_invite(new.raw_user_meta_data, false);

  -- Unless the address arrives proved: a user created by an admin, or a stack
  -- running with email confirmations off. Then there is no second chance.
  if new.email_confirmed_at is not null then
    perform public.admit_user(new.id, new.raw_user_meta_data);
  end if;

  return new;
end;
$$;

create or replace function public.handle_user_confirmed()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  perform public.admit_user(new.id, new.raw_user_meta_data);
  return new;
end;
$$;

create trigger on_auth_user_confirmed
  after update of email_confirmed_at on auth.users
  for each row
  when (old.email_confirmed_at is null and new.email_confirmed_at is not null)
  execute function public.handle_user_confirmed();

-- ------------------------------------------------------------ abandoned signups

-- The flip side of admitting late: an address that is typed in and never proved
-- leaves an auth user sitting on it forever, and the real owner of that address
-- could never sign up. It costs no invite, so a generous day is plenty — long
-- enough for anyone to find the mail, short enough that a typo is not permanent.
create or replace function public.purge_abandoned_signups()
returns integer
language sql
security definer
set search_path = public, pg_catalog
as $$
  with gone as (
    delete from auth.users
    where email_confirmed_at is null
      and created_at < now() - interval '1 day'
    returning 1
  )
  select count(*)::int from gone;
$$;

comment on function public.purge_abandoned_signups() is
  'Deletes auth users whose address was never proved, so a mistyped address does not hold itself '
  'hostage. Scheduled hourly with pg_cron; nobody holding a request token may run it.';

revoke all on function public.purge_abandoned_signups() from public, anon, authenticated;

create extension if not exists pg_cron;

-- Scheduling by name is an upsert, so re-running this migration is harmless.
select cron.schedule('purge-abandoned-signups', '0 * * * *',
  $$ select public.purge_abandoned_signups() $$);
