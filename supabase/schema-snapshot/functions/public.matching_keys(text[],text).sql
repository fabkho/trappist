CREATE OR REPLACE FUNCTION public.matching_keys(p_keys text[], p_other text)
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE PARALLEL SAFE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select coalesce(array_agg(case when k = 'andere' then 'andere:' || public.matching_fold(p_other) else k end
                            order by o), '{}')
    from unnest(p_keys) with ordinality u(k, o);
$function$
;
