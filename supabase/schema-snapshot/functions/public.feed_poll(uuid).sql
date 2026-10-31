CREATE OR REPLACE FUNCTION public.feed_poll(p_post uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_poll public.feed_polls;
  v_author uuid;
  v_closed boolean;
  v_voted boolean;
  v_results boolean;
begin
  if v_uid is null or not public.feed_post_visible(p_post) then
    return null;
  end if;
  select * into v_poll from public.feed_polls f where f.post_id = p_post;
  if not found then
    return null;
  end if;
  select p.author_id into v_author from public.feed_posts p where p.id = p_post;
  v_closed := public.feed_poll_closed(v_poll);
  v_voted := exists (select 1 from public.feed_poll_votes v where v.post_id = p_post and v.voter_id = v_uid);
  v_results := v_voted or v_closed or v_author = v_uid;
  return jsonb_build_object(
    'question', v_poll.question,
    'multi', v_poll.multi,
    'ends_at', v_poll.ends_at,
    'closed', v_closed,
    'voted', v_voted,
    'my_options', coalesce((select jsonb_agg(v.option_id order by o.position)
                              from public.feed_poll_votes v
                              join public.feed_poll_options o on o.id = v.option_id
                             where v.post_id = p_post and v.voter_id = v_uid), '[]'::jsonb),
    'results', v_results,
    'voters', case when v_results
                   then (select count(distinct v.voter_id)::int from public.feed_poll_votes v
                          where v.post_id = p_post
                            and (v.voter_id = v_uid or public.visible_between(v_uid, v.voter_id))) end,
    'locked', case when v_author = v_uid then public.feed_poll_has_votes(p_post) end,
    'options', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', o.id,
               'position', o.position,
               'label', o.label,
               'book', case when o.book_title is not null
                            then jsonb_build_object('title', o.book_title, 'author', o.book_author,
                                                    'cover', o.book_cover) end,
               'count', case when v_results
                             then (select count(*)::int from public.feed_poll_votes v
                                    where v.option_id = o.id
                                      and (v.voter_id = v_uid or public.visible_between(v_uid, v.voter_id))) end)
             order by o.position)
        from public.feed_poll_options o
       where o.post_id = p_post), '[]'::jsonb));
end;
$function$
;
