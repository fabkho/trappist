CREATE OR REPLACE FUNCTION public.keys_ok(p_keys text[], p_allowed text[], p_max integer)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select p_keys is null
      or (cardinality(p_keys) <= p_max
          and p_keys <@ p_allowed
          and cardinality(p_keys) = (select count(distinct k) from unnest(p_keys) k));
$function$
;
