CREATE OR REPLACE FUNCTION public.admin_overview()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_today date := (now() at time zone 'Europe/Berlin')::date;
  v_next public.weekends;
begin
  perform public.require_admin();

  select * into v_next from public.weekends w
   where w.is_active and w.ends_on >= v_today
   order by w.starts_on, public.weekend_name(w.title, w.volume)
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
      'id', v_next.id, 'title', v_next.title, 'volume', v_next.volume,
      'starts_on', v_next.starts_on, 'ends_on', v_next.ends_on,
      'location', v_next.location,
      'attendees', (select count(*)::int from public.profile_weekends pw
                     where pw.weekend_id = v_next.id and not public.is_banned(pw.profile_id))) end
  );
end;
$function$
;
