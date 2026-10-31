CREATE OR REPLACE FUNCTION public.matching_df(p_sides matching_side[])
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select coalesce(jsonb_object_agg(k, n), '{}')
    from (
      select k, count(distinct id) as n
        from (
          select s.id, 'g:' || g as k from unnest(p_sides) s, unnest(s.genres) g
          union all
          select s.id, 'h:' || h from unnest(p_sides) s, unnest(s.hobbies) h
          union all
          select s.id, 'b:' || (b ->> 'k') from unnest(p_sides) s, jsonb_array_elements(s.top) b
          union all
          select s.id, 'w:' || (w ->> 'id') from unnest(p_sides) s, jsonb_array_elements(s.weekends) w
          union all
          select s.id, 'a:' || (a ->> 'k') from unnest(p_sides) s, jsonb_array_elements(coalesce(s.autobuy, '[]')) a
        ) t
       group by k
    ) c;
$function$
;
