CREATE OR REPLACE FUNCTION public.matching_cache_touch()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
begin
  -- Every statement here has a WHERE: PostgREST's sessions load safeupdate, which refuses an UPDATE or DELETE
  -- without one, in functions and triggers too.
  update public.matching_cache_state set version = version + 1 where singleton;
  return null;
end;
$function$
;
