CREATE OR REPLACE FUNCTION public.screens_refresh_mirror(p_profile uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_titles text[];
begin
  select array_agg(s.title order by s.position) into v_titles from public.screens s where s.profile_id = p_profile;
  perform set_config('trappist.screens_sync', 'on', true);
  update public.profiles p set top_screens = v_titles
   where p.id = p_profile and p.top_screens is distinct from v_titles;
  perform set_config('trappist.screens_sync', 'off', true);
end;
$function$
;
