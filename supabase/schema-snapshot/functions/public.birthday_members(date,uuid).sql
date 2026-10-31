CREATE OR REPLACE FUNCTION public.birthday_members(p_day date, p_except uuid DEFAULT NULL::uuid)
 RETURNS TABLE(id uuid, name text, first_name text, age integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select p.id, p.name, (regexp_split_to_array(btrim(p.name), '\s+'))[1],
         (extract(year from p_day) - extract(year from p.birth_date))::integer
    from public.profiles p
    join public.accounts a on a.id = p.id
   where p.birth_date is not null
     and p.completed_at is not null
     and a.banned_at is null
     and not a.hidden
     and p.id is distinct from p_except
     and public.birthday_in(p.birth_date, extract(year from p_day)::integer) = p_day
   order by p.name, p.id;
$function$
;
