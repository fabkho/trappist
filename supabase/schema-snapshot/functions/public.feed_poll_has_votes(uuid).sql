CREATE OR REPLACE FUNCTION public.feed_poll_has_votes(p_post uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select exists (select 1 from public.feed_poll_votes v where v.post_id = p_post);
$function$
;
