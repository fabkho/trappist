CREATE OR REPLACE FUNCTION public.create_buddy_group(p_post uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_post public.feed_posts;
  v_book public.feed_book_posts;
  v_conv uuid;
  v_recipients uuid[];
  v_now timestamptz;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  perform public.book_chat_lock(p_post);

  select p.* into v_post from public.feed_posts p where p.id = p_post;
  select b.* into v_book from public.feed_book_posts b where b.post_id = p_post and b.status = 'buddy';
  if v_post.id is null or v_book.post_id is null or v_post.author_id is distinct from v_uid then
    raise exception 'feed_post_unavailable' using errcode = 'no_data_found';
  end if;
  -- A second tap, a second device: the same group.
  select g.conversation_id into v_conv from public.chat_groups g where g.source_post_id = p_post;
  if found then
    return v_conv;
  end if;
  if v_post.hidden_at is not null then
    raise exception 'feed_post_unavailable' using errcode = 'no_data_found';
  end if;
  if not public.profile_is_complete(v_uid) or public.is_banned(v_uid) then
    raise exception 'group_not_allowed' using errcode = 'check_violation';
  end if;
  if public.profile_hidden(v_uid) then
    raise exception 'group_member_hidden' using errcode = 'check_violation';
  end if;

  -- Whom she may see (block, ban, a hidden admin: out), exactly the people of „Wer liest mit?“.
  select coalesce(array_agg(j.account_id order by j.created_at, j.account_id), '{}') into v_recipients
    from public.feed_book_joins_readable(p_post) j;
  if cardinality(v_recipients) = 0 then
    raise exception 'call_needs_joiner' using errcode = 'check_violation';
  end if;

  v_now := clock_timestamp();
  insert into public.conversations (kind) values ('group') returning id into v_conv;
  insert into public.chat_groups (conversation_id, title, history, created_by, source_post_id, book)
  values (v_conv,
          btrim(left(btrim(v_book.book_title), 60)),
          'all', v_uid, p_post,
          jsonb_strip_nulls(jsonb_build_object('title', v_book.book_title, 'author', v_book.book_author,
                                               'cover', v_book.book_cover, 'isbn', v_book.book_isbn)));
  insert into public.chat_group_members (conversation_id, member_id, role, added_by, joined_at, last_read_at)
  values (v_conv, v_uid, 'admin', null, v_now, v_now);
  perform public.group_system_line(v_conv, 'call_group_created', v_uid, null);
  perform public.group_first_buddy_read(v_conv, p_post);

  -- Nobody is added: everybody who is dabei is invited. A group made again after the first was deleted asks them again.
  update public.feed_book_joins set chat_dismissed_at = null where post_id = p_post;
  perform public.group_invite_enqueue(v_conv, v_uid, v_recipients, p_post);
  perform public.group_invitation_changed(p_post, v_conv, v_recipients);
  return v_conv;
end;
$function$
;
