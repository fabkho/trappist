CREATE OR REPLACE FUNCTION public.matching_author_key(p_author text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE PARALLEL SAFE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select nullif(array_to_string(array(
           select w from unnest(string_to_array(public.matching_fold(p_author), ' ')) w
            where w <> '' order by w), ' '), '');
$function$
;
