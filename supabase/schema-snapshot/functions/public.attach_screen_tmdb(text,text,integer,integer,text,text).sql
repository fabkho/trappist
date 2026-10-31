CREATE OR REPLACE FUNCTION public.attach_screen_tmdb(p_title text, p_kind text, p_tmdb_id integer, p_year integer, p_name text, p_poster text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_count integer;
begin
  update public.screens s
     set kind = p_kind, tmdb_id = p_tmdb_id, year = p_year, title = left(coalesce(nullif(btrim(p_name), ''), s.title), 120),
         poster = coalesce(p_poster, s.poster), tmdb_checked_at = now()
   where s.tmdb_id is null
     and public.screen_key(s.title) = public.screen_key(p_title)
     and not exists (select 1 from public.screens o
                      where o.profile_id = s.profile_id and o.id <> s.id and o.tmdb_id = p_tmdb_id and o.kind = p_kind)
     and not exists (select 1 from public.screens o
                      where o.profile_id = s.profile_id and o.id <> s.id
                        and public.screen_key(o.title) = public.screen_key(coalesce(nullif(btrim(p_name), ''), s.title)));
  get diagnostics v_count = row_count;
  perform public.screens_refresh_mirror(x.profile_id)
     from (select distinct profile_id from public.screens where tmdb_id = p_tmdb_id and kind = p_kind) x;
  return v_count;
end;
$function$
;
