CREATE OR REPLACE FUNCTION public.visible_between(p_viewer uuid, p_member uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select public.profile_is_complete(p_viewer)
     and public.profile_is_complete(p_member)
     and not public.blocked_between(p_viewer, p_member)
     and not public.is_banned(p_viewer)
     and not public.is_banned(p_member);
$function$
;
