CREATE OR REPLACE FUNCTION public.profile_missing(p_id uuid)
 RETURNS text[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select array_remove(array[
    case when p.name is null then 'name' end,
    case when p.birth_date is null then 'birth_date' end,
    case when p.city is null or p.lat is null or p.lng is null then 'city' end
  ], null)
  from public.profiles p
  where p.id = p_id;
$function$
;
