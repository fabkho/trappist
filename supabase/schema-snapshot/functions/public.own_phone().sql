CREATE OR REPLACE FUNCTION public.own_phone()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select phone from public.member_phones where profile_id = auth.uid();
$function$
;
