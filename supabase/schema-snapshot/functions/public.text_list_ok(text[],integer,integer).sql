CREATE OR REPLACE FUNCTION public.text_list_ok(p_list text[], p_max integer, p_len integer)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select p_list is null
      or (cardinality(p_list) between 1 and p_max
          and array_position(p_list, null) is null
          and not exists (select 1 from unnest(p_list) as t(v) where char_length(t.v) not between 1 and p_len)
          and cardinality(p_list) = (select count(distinct t.v) from unnest(p_list) as t(v)));
$function$
;
