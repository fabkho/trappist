CREATE OR REPLACE FUNCTION public.clean_text_list(p_list text[])
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select nullif(coalesce(array_agg(btrim(t.v) order by t.ord)
                           filter (where nullif(btrim(t.v), '') is not null), '{}'), '{}')
    from unnest(p_list) with ordinality as t(v, ord);
$function$
;
