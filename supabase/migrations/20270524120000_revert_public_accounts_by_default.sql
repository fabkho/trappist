-- Revert "public by default, every account can hide itself" (#429).
--
-- 1.36.0 was released from the wrong repository (libellus, not TRAPPIST), so
-- its visibility change does not belong here. This migration restores
-- TRAPPIST's rules from 20261229120000_hidden_admin.sql:
--
--   * accounts.hidden defaults to false; only an admin may hold it
--     (accounts_hidden_is_admin) and never the host (accounts_host_not_hidden).
--   * set_profile_hidden(hidden) is an admin's, about her own account, never
--     the host (host_cannot_hide); a change is logged (profile_hidden /
--     profile_shown).
--   * The owner's admin account, public only because 1.36.0 cleared the flag,
--     is hidden again.

set lock_timeout = '3s';
set statement_timeout = '60s';

-- ------------------------------------------------------------- the account

alter table public.accounts
  alter column hidden set default false;

-- The owner's account is the only one hidden before 1.36.0; set it true before
-- the constraints below are added, with the same admin/non-host guard.
update public.accounts
   set hidden = true
 where id = 'db0e12f0-4754-445d-a944-8da343d7cc71'
   and role = 'admin'
   and not is_host;

alter table public.accounts
  add constraint accounts_hidden_is_admin check (not hidden or role = 'admin'),
  add constraint accounts_host_not_hidden check (not (hidden and is_host));

comment on column public.accounts.hidden is
  'The admin hid her profile from members (spec 4.5): off the map, no sheet, no requests, like an unfinished '
  'profile (member_visible). Only for an admin (accounts_hidden_is_admin), never the host '
  '(accounts_host_not_hidden). Written only by set_profile_hidden(); readable by her and admins.';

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
  if p_hidden is null then
    raise exception 'profile_hidden_required' using errcode = 'check_violation';
  end if;
  -- admin_only for a member, a banned admin and nobody signed in.
  v_uid := public.require_admin();

  select a.hidden into v_was from public.accounts a where a.id = v_uid for update;
  if p_hidden and public.is_host_account(v_uid) then
    raise exception 'host_cannot_hide' using errcode = 'check_violation';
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
  'An admin hides (true) or shows (false) her own profile to members; returns the flag as stored. Idempotent; '
  'a change is logged (profile_hidden / profile_shown). Raises profile_hidden_required, admin_only (members, '
  'a banned admin), host_cannot_hide (the host must stay reachable; showing is always allowed).';

revoke all on function public.set_profile_hidden(boolean) from public, anon;
grant execute on function public.set_profile_hidden(boolean) to authenticated;
