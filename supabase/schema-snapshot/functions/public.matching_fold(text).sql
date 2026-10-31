CREATE OR REPLACE FUNCTION public.matching_fold(p_text text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE PARALLEL SAFE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select btrim(regexp_replace(
           regexp_replace(
             regexp_replace(
               replace(regexp_replace(normalize(lower(coalesce(p_text, '')), NFKD), '[\u0300-\u036f]', '', 'g'),
                       'ß', 'ss'),
               '[^[:alnum:]]+', ' ', 'g'),
             '\m(der|die|das|the|a|an|ein|eine|und|and)\M', ' ', 'g'),
           '\s+', ' ', 'g'));
$function$
;
