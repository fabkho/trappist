CREATE OR REPLACE FUNCTION public.group_cap(p_visibility text)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select case when p_visibility = 'public' then 200 else 30 end;
$function$
;
