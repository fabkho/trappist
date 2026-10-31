CREATE OR REPLACE FUNCTION public.feed_comment_log_detail(p_comment feed_comments, p_extra jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select jsonb_build_object('comment_id', p_comment.id, 'post_id', p_comment.post_id,
                            'author_id', p_comment.author_id,
                            'excerpt', left(coalesce(p_comment.body, ''), 80)) || coalesce(p_extra, '{}'::jsonb);
$function$
;
