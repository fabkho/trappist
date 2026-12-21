-- Every account is public by default; any account may hide itself.
--
-- The owner's decision (2026-12-20): every existing and new account is public
-- by default, and any account (member, admin or host) can switch itself to
-- private in Einstellungen → Sichtbarkeit (accounts.hidden = true). Hiding
-- keeps the same meaning as before: off the map, sheet closed, no connection
-- requests, while existing conversations, pending requests, groups and chats
-- keep working.
--
-- The old role checks (accounts_hidden_is_admin, accounts_host_not_hidden) are
-- gone, and the flag is set only through set_profile_hidden(hidden) on the
-- caller's own account, logged in the Protokoll (profile_hidden /
-- profile_shown). Existing hidden accounts become public in this migration.

set lock_timeout = '3s';
set statement_timeout = '60s';

-- ------------------------------------------------------------- the account

alter table public.accounts
  drop constraint accounts_hidden_is_admin,
  drop constraint accounts_host_not_hidden;

alter table public.accounts
  alter column hidden set default false;

update public.accounts set hidden = false where hidden;

comment on column public.accounts.hidden is
  'The account hid its profile from members (Einstellungen → Sichtbarkeit): off the map, no sheet, no '
  'requests, like an unfinished profile (member_visible). Any account may hide itself; public (false) by '
  'default. Written only by set_profile_hidden(); readable by the account itself and admins.';

-- No grant covers the column: `grant update (role)` stays the only one, so a
-- member's or admin's request cannot write it except through the function.

-- ------------------------------------------------------- set_profile_hidden

create or replace function public.set_profile_hidden(p_hidden boolean)
returns boolean
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid;
  v_was boolean;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if public.is_banned(v_uid) then
    raise exception 'account_banned' using errcode = 'insufficient_privilege';
  end if;
  if p_hidden is null then
    raise exception 'profile_hidden_required' using errcode = 'check_violation';
  end if;

  select a.hidden into v_was from public.accounts a where a.id = v_uid for update;
  if not found then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  if v_was is distinct from p_hidden then
    update public.accounts set hidden = p_hidden where id = v_uid;
    perform public.admin_log_write(case when p_hidden then 'profile_hidden' else 'profile_shown' end,
                                   v_uid, public.account_label(v_uid));
  end if;
  return p_hidden;
end;
$$;

comment on function public.set_profile_hidden(boolean) is
  'Any authenticated, non-banned account hides (true) or shows (false) its own profile to members; returns '
  'the flag as stored. Idempotent; a change is logged (profile_hidden / profile_shown). Raises '
  'not_signed_in, account_banned and profile_hidden_required.';

revoke all on function public.set_profile_hidden(boolean) from public, anon;
grant execute on function public.set_profile_hidden(boolean) to authenticated;
