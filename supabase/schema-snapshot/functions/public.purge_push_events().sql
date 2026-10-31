CREATE OR REPLACE FUNCTION public.purge_push_events()
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  delete from public.push_events where created_at < now() - interval '7 days';
$function$
;
