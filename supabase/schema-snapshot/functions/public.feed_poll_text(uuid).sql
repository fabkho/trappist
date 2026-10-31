CREATE OR REPLACE FUNCTION public.feed_poll_text(p_post uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select f.question || coalesce(E'\n' || (
           select string_agg('· ' || coalesce(o.label, o.book_title || coalesce(' – ' || o.book_author, '')),
                             E'\n' order by o.position)
             from public.feed_poll_options o where o.post_id = f.post_id), '')
    from public.feed_polls f where f.post_id = p_post;
$function$
;
