CREATE OR REPLACE FUNCTION public.matching_rarity(p_df jsonb, p_n integer, p_key text)
 RETURNS double precision
 LANGUAGE sql
 IMMUTABLE PARALLEL SAFE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select case when p_n <= 2 then 1.0
              else greatest(0.15, ln(p_n::double precision / greatest(2, coalesce((p_df ->> p_key)::integer, 2)))
                                  / ln(p_n / 2.0)) end;
$function$
;
