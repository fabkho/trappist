CREATE OR REPLACE FUNCTION public.feed_comment_count(p_post uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select count(*)::int
    from public.feed_comments_readable(p_post) c
   where c.deleted_at is null
     and (c.hidden_at is null or c.author_id = auth.uid());
$function$
;
