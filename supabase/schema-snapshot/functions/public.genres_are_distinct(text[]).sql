CREATE OR REPLACE FUNCTION public.genres_are_distinct(p_genres text[])
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select cardinality(p_genres) = (select count(distinct g) from unnest(p_genres) as g);
$function$
;
