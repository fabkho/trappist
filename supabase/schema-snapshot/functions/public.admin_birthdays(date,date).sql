CREATE OR REPLACE FUNCTION public.admin_birthdays(p_from date, p_to date)
 RETURNS TABLE(member_id uuid, name text, avatar_path text, updated_at timestamp with time zone, city text, birth_date date, birthday date, turning integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
begin
  perform public.require_admin();
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 366 then
    raise exception 'admin_range_invalid' using errcode = 'check_violation';
  end if;

  -- Every year the range touches (at most two), each member's birthday in it,
  -- the first one inside the range. Members with a complete profile who are
  -- not banned: the ones the organizer would congratulate.
  return query
    select p.id, p.name, p.avatar_path, p.updated_at, p.city, p.birth_date, b.day,
           (extract(year from b.day) - extract(year from p.birth_date))::integer
      from public.profiles p
      cross join lateral (
        select min(public.birthday_in(p.birth_date, y)) as day
          from generate_series(extract(year from p_from)::integer, extract(year from p_to)::integer) as y
         where public.birthday_in(p.birth_date, y) between p_from and p_to) b
     where p.birth_date is not null
       and p.completed_at is not null
       and not public.is_banned(p.id)
       and b.day is not null
     order by b.day, p.name, p.id;
end;
$function$
;
