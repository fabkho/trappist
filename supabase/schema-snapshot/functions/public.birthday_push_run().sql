CREATE OR REPLACE FUNCTION public.birthday_push_run()
 RETURNS integer
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select case when extract(hour from now() at time zone 'Europe/Berlin') = 8
              then public.birthday_push_enqueue() else 0 end;
$function$
;
