CREATE OR REPLACE FUNCTION public.feed_poll_closed(p feed_polls)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select p.closed_at is not null or (p.ends_at is not null and p.ends_at <= now());
$function$
;
