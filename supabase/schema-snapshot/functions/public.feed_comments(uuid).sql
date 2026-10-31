CREATE OR REPLACE FUNCTION public.feed_comments(p_post uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_author uuid;
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if not public.feed_post_visible(p_post) then
    raise exception 'feed_post_unavailable' using errcode = 'no_data_found';
  end if;
  select p.author_id into v_author from public.feed_posts p where p.id = p_post;

  return coalesce((
    with c as (select * from public.feed_comments_readable(p_post))
    select jsonb_agg(
             public.feed_comment_json(t, v_author)
             || jsonb_build_object('replies', coalesce((
                  select jsonb_agg(public.feed_comment_json(r, v_author) order by r.created_at, r.id)
                    from c r where r.parent_id = t.id), '[]'::jsonb))
             order by t.created_at, t.id)
      from (select * from c where c.parent_id is null order by c.created_at, c.id limit 500) t), '[]'::jsonb);
end;
$function$
;
