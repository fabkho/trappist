-- "Neu diese Woche" counts complete profiles only (issue #48, docs/parity.md
-- "Übersicht").
--
-- The tile stands next to "Mitglieder", which is members_complete: accounts
-- that are not banned and whose profile is complete. members_new_this_week
-- counted every account of the last seven days, a member still in the wizard
-- included, so the newer number could be the larger one (her signup lands in
-- the last seven days, her completed profile does not exist yet).
--
-- Both numbers now mean the same member, only over different windows: the
-- figure under "Neu diese Woche" is at most the figure under "Mitglieder", and
-- it matches what the list behind it shows (the store filters its week view by
-- `completed` too, `web/app/stores/orga.ts`). Someone who signed up this week
-- and is still in the wizard stays on the Übersicht as
-- "Profil unvollständig" (?ansicht=unvollstaendig).
--
-- Only this one subquery changes; the rest is the definition of
-- 20261215140000_orga.sql.

create or replace function public.admin_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_today date := (now() at time zone 'Europe/Berlin')::date;
  v_next public.weekends;
begin
  perform public.require_admin();

  select * into v_next from public.weekends w
   where w.is_active and w.ends_on >= v_today
   order by w.starts_on, w.title
   limit 1;

  return jsonb_build_object(
    'members_complete', (select count(*)::int from public.accounts a join public.profiles p on p.id = a.id
                          where a.banned_at is null and p.completed_at is not null),
    'members_new_this_week', (select count(*)::int from public.accounts a join public.profiles p on p.id = a.id
                               where a.banned_at is null and p.completed_at is not null
                                 and a.created_at > now() - interval '7 days'),
    'members_incomplete', (select count(*)::int from public.accounts a join public.profiles p on p.id = a.id
                            where a.banned_at is null and p.completed_at is null and a.role = 'member'),
    'members_banned', (select count(*)::int from public.accounts a where a.banned_at is not null),
    'reports_open', (select count(*)::int from public.reports r where r.resolved_at is null),
    'invites_active', (select count(*)::int from public.invite_codes c where public.invite_state(c) = 'active'),
    'birthdays_today', coalesce((
      select jsonb_agg(to_jsonb(b) order by b.birthday, b.name)
        from public.admin_birthdays(v_today, v_today) b), '[]'::jsonb),
    'birthdays_this_week', coalesce((
      select jsonb_agg(to_jsonb(b) order by b.birthday, b.name)
        from public.admin_birthdays(v_today + 1, v_today + 6) b), '[]'::jsonb),
    'next_weekend', case when v_next.id is null then null else jsonb_build_object(
      'id', v_next.id, 'title', v_next.title, 'starts_on', v_next.starts_on, 'ends_on', v_next.ends_on,
      'location', v_next.location,
      'attendees', (select count(*)::int from public.profile_weekends pw
                     where pw.weekend_id = v_next.id and not public.is_banned(pw.profile_id))) end
  );
end;
$$;

comment on function public.admin_overview() is
  'The Orga tab''s head: members_complete, members_new_this_week (complete profiles of the last 7 days, so '
  'never more than members_complete), members_incomplete (members still in the wizard), members_banned, '
  'reports_open, invites_active, birthdays_today and birthdays_this_week (the six days after today) as '
  'admin_birthdays() rows, next_weekend {id, title, starts_on, ends_on, location, attendees} or null. '
  'Banned members are counted only as banned. Raises admin_only.';

revoke all on function public.admin_overview() from public, anon;
grant execute on function public.admin_overview() to authenticated;
