CREATE OR REPLACE FUNCTION public.caller_banned()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select public.is_banned(auth.uid());
$function$
;
