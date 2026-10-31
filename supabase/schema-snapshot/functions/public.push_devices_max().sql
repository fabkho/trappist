CREATE OR REPLACE FUNCTION public.push_devices_max()
 RETURNS integer
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$ select 10 $function$
;
