CREATE OR REPLACE FUNCTION public.feed_pinned()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select public.feed_post(p.id) from public.feed_posts p where p.pinned_at is not null;
$function$
;
