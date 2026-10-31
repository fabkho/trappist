CREATE OR REPLACE FUNCTION public.forget_screen_tmdb(p_kind text, p_tmdb_id integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_count integer;
begin
  update public.screens
     set kind = null, tmdb_id = null, year = null, poster = null, tmdb_checked_at = null
   where kind = p_kind and tmdb_id = p_tmdb_id;
  get diagnostics v_count = row_count;
  return v_count;
end;
$function$
;
