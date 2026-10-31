CREATE OR REPLACE FUNCTION public.edit_poll(p_post uuid, p_question text, p_ends_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_question text := btrim(coalesce(p_question, ''), E' \t\n\r');
  v_poll public.feed_polls;
  v_post public.feed_posts;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  select * into v_post from public.feed_posts p where p.id = p_post and p.author_id = v_uid and p.kind = 'poll' for update;
  if not found then
    raise exception 'feed_post_unavailable' using errcode = 'no_data_found';
  end if;
  if v_post.hidden_at is not null then
    raise exception 'feed_post_hidden' using errcode = 'check_violation';
  end if;
  select * into v_poll from public.feed_polls f where f.post_id = p_post for update;
  if public.feed_poll_closed(v_poll) then
    raise exception 'feed_poll_closed' using errcode = 'check_violation';
  end if;
  if char_length(v_question) not between 1 and 300 then
    raise exception 'feed_poll_question_invalid' using errcode = 'check_violation';
  end if;
  if p_ends_at is not null
     and (p_ends_at <= now() or p_ends_at > v_post.created_at + interval '30 days') then
    raise exception 'feed_poll_end_invalid' using errcode = 'check_violation';
  end if;
  -- feed_polls_lock refuses what the votes forbid (feed_poll_locked).
  update public.feed_polls set question = v_question, ends_at = p_ends_at where post_id = p_post;
  if v_question is distinct from v_poll.question then
    update public.feed_posts set edited_at = now() where id = p_post;
  end if;
  return public.feed_poll(p_post);
end;
$function$
;
