CREATE OR REPLACE FUNCTION public.member_topic(p_member uuid)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select 'member:' || p_member::text;
$function$
;
