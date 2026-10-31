CREATE OR REPLACE FUNCTION public.screens_to_refresh(p_limit integer, p_days integer DEFAULT 150)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select jsonb_build_object(
    'entries', coalesce((
      select jsonb_agg(jsonb_build_object('kind', x.kind, 'tmdb_id', x.tmdb_id) order by x.checked)
        from (select s.kind, s.tmdb_id, min(s.tmdb_checked_at) as checked
                from public.screens s
               where s.tmdb_id is not null and s.tmdb_checked_at < now() - make_interval(days => p_days)
               group by s.kind, s.tmdb_id
               order by min(s.tmdb_checked_at)
               limit greatest(p_limit, 0)) x), '[]'::jsonb),
    'total', (select count(*) from (select 1 from public.screens s
                                     where s.tmdb_id is not null and s.tmdb_checked_at < now() - make_interval(days => p_days)
                                     group by s.kind, s.tmdb_id) d));
$function$
;
