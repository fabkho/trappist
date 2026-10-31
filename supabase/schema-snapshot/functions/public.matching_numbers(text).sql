CREATE OR REPLACE FUNCTION public.matching_numbers(p_key text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE PARALLEL SAFE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select coalesce(string_agg(t, ' ' order by t), '')
    from regexp_split_to_table(coalesce(p_key, ''), ' ') t
   where t ~ '^([0-9]+|ii|iii|iv|vi|vii|viii|ix)$';
$function$
;
