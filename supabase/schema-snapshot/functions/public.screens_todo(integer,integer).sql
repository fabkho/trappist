CREATE OR REPLACE FUNCTION public.screens_todo(p_limit integer, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select jsonb_build_object(
    'screens', coalesce((
      select jsonb_agg(x.title order by x.title)
        from (select d.title
                from (select distinct on (public.screen_key(s.title)) s.title
                        from public.screens s
                       where s.tmdb_id is null
                       order by public.screen_key(s.title), s.title) d
               order by d.title
               limit greatest(p_limit, 0) offset greatest(p_offset, 0)) x), '[]'::jsonb),
    'total', (select count(distinct public.screen_key(s.title)) from public.screens s where s.tmdb_id is null));
$function$
;
