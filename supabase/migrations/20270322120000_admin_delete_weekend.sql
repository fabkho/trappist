-- The Orga can delete a retired weekend for good (owner, 2026-10-13), so its Volume number is free again.
--
--   admin_weekend_delete_impact(p_id)  what a delete takes with it: volume, invite codes, members
--   admin_delete_weekend(p_id)         deletes a RETIRED weekend (an active one: admin_weekend_active)
--
-- What hangs on a weekend (every FK to weekends) and what happens to it:
--   profile_weekends.weekend_id      ON DELETE CASCADE   the member's link is removed; her profile stays.
--   invite_codes.weekend_id          ON DELETE SET NULL  NOT left to the FK: the weekend's codes are DELETED
--                                    first (a live code of a weekend that is gone would sign people up
--                                    without a weekend, and VOLUME<n> must be free for the next Volume n).
--   invite_redemptions.weekend_id    ON DELETE SET NULL  rows of the deleted codes go with their codes
--                                    (cascade on invite_code_id); accounts.invite_code_id is set null, so
--                                    every member who joined with such a code keeps her account.
--   admin_log                        keeps working: no FK; the deletion is logged as 'weekend_deleted' with
--                                    a snapshot (volume, dates, location, how many codes and members).
-- Nothing else references weekends (no conversations, push or host tables).

alter table public.admin_log drop constraint admin_log_action_known;
alter table public.admin_log add constraint admin_log_action_known check (action in (
  'weekend_created', 'weekend_updated', 'weekend_retired', 'weekend_restored', 'weekend_deleted',
  'invite_created', 'invite_revoked',
  'member_banned', 'member_unbanned',
  'report_resolved',
  'profile_hidden', 'profile_shown',
  'member_weekend_added', 'member_weekend_removed',
  'option_added', 'option_renamed', 'options_reordered', 'option_retired', 'option_restored'));

create function public.admin_weekend_delete_impact(p_id uuid)
returns table (volume integer, invite_codes integer, members integer, is_active boolean)
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
begin
  perform public.require_admin();
  return query
    select w.volume,
           (select count(*)::integer from public.invite_codes c where c.weekend_id = w.id),
           (select count(*)::integer from public.profile_weekends pw where pw.weekend_id = w.id),
           w.is_active
      from public.weekends w
     where w.id = p_id;
  if not found then
    raise exception 'admin_weekend_unavailable' using errcode = 'no_data_found';
  end if;
end;
$$;

comment on function public.admin_weekend_delete_impact(uuid) is
  'What deleting a weekend takes with it: its volume, the number of its invite codes and of members linked '
  'to it (all of them, banned ones too), and whether it is still active. Orga only. Raises '
  'admin_weekend_unavailable, admin_only.';

revoke all on function public.admin_weekend_delete_impact(uuid) from public, anon;
grant execute on function public.admin_weekend_delete_impact(uuid) to authenticated;

create function public.admin_delete_weekend(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_w public.weekends;
  v_codes integer;
  v_members integer;
begin
  perform public.require_admin();
  select * into v_w from public.weekends w where w.id = p_id for update;
  if not found then
    raise exception 'admin_weekend_unavailable' using errcode = 'no_data_found';
  end if;
  if v_w.is_active then
    raise exception 'admin_weekend_active' using errcode = 'check_violation';
  end if;

  select count(*)::integer into v_members from public.profile_weekends pw where pw.weekend_id = p_id;
  with gone as (delete from public.invite_codes c where c.weekend_id = p_id returning 1)
  select count(*)::integer into v_codes from gone;

  delete from public.weekends where id = p_id;  -- profile_weekends cascade

  perform public.admin_log_write('weekend_deleted', p_id, 'Volume ' || v_w.volume,
    jsonb_build_object('volume', v_w.volume, 'starts_on', v_w.starts_on, 'ends_on', v_w.ends_on,
                       'location', v_w.location, 'invite_codes', v_codes, 'members', v_members));
end;
$$;

comment on function public.admin_delete_weekend(uuid) is
  'Deletes a RETIRED weekend for good and frees its Volume number: its invite codes (and their redemptions) '
  'are deleted, the members'' links removed, the Protokoll keeps a snapshot line (weekend_deleted). Orga only. '
  'Raises admin_weekend_unavailable, admin_weekend_active (not retired), admin_only.';

revoke all on function public.admin_delete_weekend(uuid) from public, anon;
grant execute on function public.admin_delete_weekend(uuid) to authenticated;
