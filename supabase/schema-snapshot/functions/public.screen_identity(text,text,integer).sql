CREATE OR REPLACE FUNCTION public.screen_identity(p_title text, p_kind text, p_tmdb_id integer)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select case when p_tmdb_id is not null then 'tmdb:' || p_kind || ':' || p_tmdb_id
              else 'title:' || public.screen_key(p_title) end;
$function$
;
