CREATE OR REPLACE FUNCTION public.matching_dice(a text[], b text[], p_prefix text, p_df jsonb, p_n integer)
 RETURNS double precision
 LANGUAGE sql
 IMMUTABLE PARALLEL SAFE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  with w as (
    select k, x, case when p_prefix is null then 1.0
                      else 0.4 + public.matching_rarity(p_df, p_n, p_prefix || k) end as w
      from (select k, 'a' as x from unnest(a) k union all select k, 'b' from unnest(b) k) t
  )
  select coalesce(2 * (select sum(w) from w where x = 'a' and k = any(b))
                  / nullif((select sum(w) from w), 0), 0);
$function$
;
