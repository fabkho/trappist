CREATE OR REPLACE FUNCTION public.report_feed_item(p_post uuid, p_comment uuid, p_reason text, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_note text := nullif(btrim(coalesce(p_note, ''), E' \t\n\r'), '');
  v_post public.feed_posts;
  v_comment public.feed_comments;
  v_post_id uuid;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_reason is null
     or p_reason not in ('belaestigung', 'spam', 'unangemessen', 'fake', 'sonstiges') then
    raise exception 'report_reason_invalid' using errcode = 'check_violation';
  end if;
  if char_length(v_note) > 1000 then
    raise exception 'report_note_too_long' using errcode = 'check_violation';
  end if;
  if (p_post is null) = (p_comment is null) then
    raise exception 'report_target_invalid' using errcode = 'check_violation';
  end if;

  if p_post is not null then
    select * into v_post from public.feed_posts p where p.id = p_post and public.feed_post_visible(p.id);
    if not found then
      raise exception 'report_post_unavailable' using errcode = 'check_violation';
    end if;
    if v_post.author_id = v_uid then
      raise exception 'report_self' using errcode = 'check_violation';
    end if;
  else
    select c.post_id into v_post_id from public.feed_comments c where c.id = p_comment;
    select c.* into v_comment from public.feed_comments_readable(v_post_id) c
     where c.id = p_comment and c.deleted_at is null and c.hidden_at is null and c.author_id is not null;
    if not found then
      raise exception 'report_comment_unavailable' using errcode = 'check_violation';
    end if;
    if v_comment.author_id = v_uid then
      raise exception 'report_self' using errcode = 'check_violation';
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('report_reporter:' || v_uid::text, 0));
  if (select count(*) from public.reports
       where reporter_id = v_uid and created_at > now() - interval '24 hours') >= 5 then
    raise exception 'report_rate_limited' using errcode = 'check_violation';
  end if;

  if p_post is not null then
    insert into public.reports (reporter_id, reported_id, reason, note, post_id, excerpt, item_kind)
    values (v_uid, v_post.author_id, p_reason, v_note, v_post.id, left(coalesce(public.feed_book_text(v_post.id, v_post.body), v_post.body, public.feed_poll_text(v_post.id)), 2000), 'post');
  else
    insert into public.reports (reporter_id, reported_id, reason, note, comment_id, excerpt, item_kind)
    values (v_uid, v_comment.author_id, p_reason, v_note, v_comment.id, left(v_comment.body, 2000), 'comment');
  end if;
end;
$function$
;
