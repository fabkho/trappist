CREATE OR REPLACE FUNCTION public.group_may_add(p_member uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select public.feed_is_friend(p_member)
     and public.visible_between(auth.uid(), p_member)
     and public.visible_between(p_member, auth.uid())
     and not public.profile_hidden(p_member);
$function$
;
