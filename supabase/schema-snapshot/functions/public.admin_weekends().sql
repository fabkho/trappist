CREATE OR REPLACE FUNCTION public.admin_weekends()
 RETURNS TABLE(id uuid, title text, starts_on date, ends_on date, location text, volume integer, is_active boolean, state text, attendees integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_today date := (now() at time zone 'Europe/Berlin')::date;
begin
  perform public.require_admin();
  return query
    select w.id, w.title, w.starts_on, w.ends_on, w.location, w.volume, w.is_active, s.state,
           (select count(*)::int from public.profile_weekends pw
             where pw.weekend_id = w.id and not public.is_banned(pw.profile_id))
      from public.weekends w
      cross join lateral (
        select case when not w.is_active then 'retired'
                    when w.ends_on >= v_today then 'upcoming'
                    else 'past' end as state) s
     order by case s.state when 'upcoming' then 0 when 'past' then 1 else 2 end,
              case when s.state = 'upcoming' then w.starts_on end asc,
              w.starts_on desc, public.weekend_name(w.title, w.volume);
end;
$function$
;
