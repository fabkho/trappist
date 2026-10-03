-- Notification settings (spec 4.5, §5; #21; read by Web Push, #18).
--
-- Three switches, all on until she turns one off: a connect request for her
-- (requests), a message in one of her conversations (messages), her request
-- accepted (accepts). A member without a row has the defaults; the row is
-- written the first time she changes anything. Private to her: no grant, no
-- policy, only the two functions below (and the database, as push will).

create table public.notification_prefs (
  profile_id uuid primary key references public.profiles on delete cascade,
  requests   boolean not null default true,
  messages   boolean not null default true,
  accepts    boolean not null default true,
  updated_at timestamptz not null default now()
);

comment on table public.notification_prefs is
  'Which push notifications a member wants (spec 4.5, #21): requests, messages, accepts; true unless she '
  'turned it off. No row = all on. Read and written only through get_/set_notification_prefs() by her, and '
  'by the database (push, #18).';

alter table public.notification_prefs enable row level security;
revoke all on public.notification_prefs from anon, authenticated;

-- ------------------------------------------------------------------- read

create or replace function public.get_notification_prefs()
returns table (requests boolean, messages boolean, accepts boolean, updated_at timestamptz)
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  return query
    select coalesce(n.requests, true), coalesce(n.messages, true), coalesce(n.accepts, true), n.updated_at
      from (select 1) as one
      left join public.notification_prefs n on n.profile_id = v_uid;
end;
$$;

comment on function public.get_notification_prefs() is
  'The caller''s notification settings: requests, messages, accepts (true unless she turned it off), '
  'updated_at (null while she never changed anything). Always one row. Raises not_signed_in.';

revoke all on function public.get_notification_prefs() from public, anon;
grant execute on function public.get_notification_prefs() to authenticated;

-- ------------------------------------------------------------------ write

create or replace function public.set_notification_prefs(
  p_requests boolean default null,
  p_messages boolean default null,
  p_accepts  boolean default null)
returns table (requests boolean, messages boolean, accepts boolean, updated_at timestamptz)
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  -- Null leaves a switch as it is, so one toggle sends one value.
  insert into public.notification_prefs as n (profile_id, requests, messages, accepts)
  values (v_uid, coalesce(p_requests, true), coalesce(p_messages, true), coalesce(p_accepts, true))
  on conflict (profile_id) do update
    set requests   = coalesce(p_requests, n.requests),
        messages   = coalesce(p_messages, n.messages),
        accepts    = coalesce(p_accepts, n.accepts),
        updated_at = now();

  return query select * from public.get_notification_prefs();
end;
$$;

comment on function public.set_notification_prefs(boolean, boolean, boolean) is
  'Changes the caller''s notification settings; a null argument leaves that switch as it is. Returns the '
  'settings as they are now (like get_notification_prefs). Raises not_signed_in.';

revoke all on function public.set_notification_prefs(boolean, boolean, boolean) from public, anon;
grant execute on function public.set_notification_prefs(boolean, boolean, boolean) to authenticated;
