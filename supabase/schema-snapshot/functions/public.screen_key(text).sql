CREATE OR REPLACE FUNCTION public.screen_key(p_title text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select lower(regexp_replace(btrim(p_title), '\s+', ' ', 'g'));
$function$
;
