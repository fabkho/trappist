CREATE OR REPLACE FUNCTION public.feed_comment_json(c feed_comments, p_post_author uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select jsonb_build_object(
           'id', c.id,
           'parent_id', c.parent_id,
           'author_id', case when c.deleted_at is null then c.author_id end,
           'author_name', case when c.deleted_at is null then a.name end,
           'author_avatar_path', case when c.deleted_at is null then a.avatar_path end,
           'author_updated_at', case when c.deleted_at is null then a.updated_at end,
           'body', case when c.deleted_at is not null then null
                        when c.hidden_at is not null and c.author_id is distinct from auth.uid() then null
                        else c.body end,
           'media_url', case when c.deleted_at is not null then null
                             when c.hidden_at is not null and c.author_id is distinct from auth.uid() then null
                             else c.media_url end,
           'media_width', case when c.deleted_at is not null then null
                               when c.hidden_at is not null and c.author_id is distinct from auth.uid() then null
                               else c.media_width end,
           'media_height', case when c.deleted_at is not null then null
                                when c.hidden_at is not null and c.author_id is distinct from auth.uid() then null
                                else c.media_height end,
           'created_at', c.created_at,
           'edited_at', c.edited_at,
           'deleted', c.deleted_at is not null,
           'hidden', c.deleted_at is null and c.hidden_at is not null,
           'mine', c.deleted_at is null and c.author_id = auth.uid(),
           'can_edit', c.deleted_at is null and c.hidden_at is null and c.author_id = auth.uid(),
           'can_delete', c.deleted_at is null and (c.author_id = auth.uid() or p_post_author = auth.uid()))
    from (select 1) one
    left join public.profiles a on a.id = c.author_id;
$function$
;
