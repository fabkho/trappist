CREATE OR REPLACE FUNCTION public.feed_may_react(p_post uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select not public.profile_hidden(auth.uid()) and public.feed_post_visible(p_post);
$function$
;
