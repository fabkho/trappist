CREATE OR REPLACE FUNCTION public.feed_log_detail(p_post feed_posts, p_extra jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select jsonb_build_object('post_id', p_post.id, 'author_id', p_post.author_id,
                            'excerpt', left(coalesce(p_post.body, ''), 80)) || coalesce(p_extra, '{}'::jsonb);
$function$
;
