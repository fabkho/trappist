CREATE OR REPLACE FUNCTION public.feed_post(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v jsonb;
begin
  select jsonb_build_object(
           'id', p.id,
           'author_id', p.author_id,
           'author_name', a.name,
           'author_avatar_path', a.avatar_path,
           'author_updated_at', a.updated_at,
           'kind', p.kind,
           'visibility', p.visibility,
           'body', p.body,
           'created_at', p.created_at,
           'edited_at', p.edited_at,
           'pinned', p.pinned_at is not null,
           'hidden', p.hidden_at is not null,
           'mine', p.author_id = auth.uid(),
           'can_edit', p.author_id = auth.uid() and p.hidden_at is null,
           'my_reaction', rx.j ->> 'my',
           'reactions', rx.j -> 'counts',
           'comment_count', public.feed_comment_count(p.id),
           'images', public.feed_post_images(p.id),
           'poll', case when p.kind = 'poll' then public.feed_poll(p.id) end,
           'book', case when p.kind = 'book' then public.feed_book(p.id) end)
    into v
    from public.feed_posts p
    left join public.profiles a on a.id = p.author_id
   cross join lateral (select public.feed_reaction_summary(p.id) as j) rx
   where p.id = p_id;
  if v is null then
    raise exception 'feed_post_unavailable' using errcode = 'no_data_found';
  end if;
  return v;
end;
$function$
;
