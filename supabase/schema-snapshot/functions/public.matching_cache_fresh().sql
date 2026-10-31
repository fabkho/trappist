CREATE OR REPLACE FUNCTION public.matching_cache_fresh()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_version bigint;
begin
  if (select s.version from public.matching_cache_state s)
     = (select m.built_version from public.matching_cache_meta m) then
    return;
  end if;

  -- One rebuild at a time; whoever waited here finds the cache fresh afterwards (or rebuilds once more when a write
  -- came in meanwhile).
  perform pg_advisory_xact_lock(hashtextextended('public.matching_cache', 0));

  -- The version first, the inputs after (a later snapshot): see the top of this file.
  select s.version into v_version from public.matching_cache_state s;
  if v_version = (select m.built_version from public.matching_cache_meta m) then
    return;
  end if;

  delete from public.matching_cache where id is not null;  -- a WHERE for safeupdate (see matching_cache_touch)
  insert into public.matching_cache (id, side) select s.id, s from public.matching_sides() s;
  update public.matching_cache_meta m
     set built_version = v_version,
         df = public.matching_df(array(select c.side from public.matching_cache c)),
         n = (select count(*) from public.matching_cache),
         built_at = now()
   where m.singleton;
end;
$function$
;
