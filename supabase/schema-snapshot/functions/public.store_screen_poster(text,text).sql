CREATE OR REPLACE FUNCTION public.store_screen_poster(p_title text, p_cover text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  insert into public.screen_posters (title_key, cover, checked_at)
  values (public.screen_key(p_title), p_cover, now())
  on conflict (title_key) do update
    set cover = coalesce(excluded.cover, public.screen_posters.cover),
        checked_at = excluded.checked_at;
  update public.screens
     set poster = p_cover
   where p_cover is not null and poster is null and tmdb_id is null
     and public.screen_key(title) = public.screen_key(p_title);
$function$
;
