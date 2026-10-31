CREATE OR REPLACE FUNCTION public.weekend_name(p_title text, p_volume integer)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select coalesce(nullif(btrim(coalesce(p_title, '')), ''), 'Volume ' || p_volume);
$function$
;
