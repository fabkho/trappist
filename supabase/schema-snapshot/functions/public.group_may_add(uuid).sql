CREATE OR REPLACE FUNCTION public.group_may_add(p_member uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select p_member is not null
     and coalesce(public.profile_is_complete(p_member), false)
     and not coalesce(public.is_banned(p_member), false)
     and not coalesce(public.profile_hidden(p_member), false)
     and coalesce(public.visible_between(auth.uid(), p_member), false)
     and coalesce(public.visible_between(p_member, auth.uid()), false);
$function$
;
