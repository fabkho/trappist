CREATE OR REPLACE FUNCTION public.refresh_screen_tmdb(p_kind text, p_tmdb_id integer, p_title text, p_year integer, p_poster text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_count integer;
begin
  update public.screens s
     set title = case when nullif(btrim(p_title), '') is not null
                       and not exists (select 1 from public.screens o
                                        where o.profile_id = s.profile_id and o.id <> s.id
                                          and public.screen_key(o.title) = public.screen_key(p_title))
                      then left(btrim(p_title), 120) else s.title end,
         year = p_year, poster = coalesce(p_poster, s.poster), tmdb_checked_at = now()
   where s.kind = p_kind and s.tmdb_id = p_tmdb_id;
  get diagnostics v_count = row_count;
  perform public.screens_refresh_mirror(x.profile_id)
     from (select distinct profile_id from public.screens where kind = p_kind and tmdb_id = p_tmdb_id) x;
  return v_count;
end;
$function$
;
