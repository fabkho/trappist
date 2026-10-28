-- Group follow-ups (docs/plans/groups.md, Follow-ups): a fresh invitation reaches the invitee live.
--
--   group_invitees(post)                                     who is invited to the call's group now (derived, not dismissed)
--   group_invitation_changed(post, conversation, members[])  `group.invitation` {post_id, conversation_id} to each member's own
--                                                            topic, Friends reads the inbox again
--   create_buddy_group / set_book_chat / join_book_read      + the nudge (each re-created from its newest body, 20270508120000)
--
-- The hidden message in the inbox needed nothing: inbox() has read a hidden last message blank (message_as_read) with
-- last_hidden since G8 (20270507120000, pgTAP in reports_test.sql), and message.hidden reaches the open Friends list.

set lock_timeout = '3s';

-- The members invited to call p_post's group right now and who have not said „Nicht jetzt“. Internal.
create or replace function public.group_invitees(p_post uuid)
returns uuid[]
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select coalesce(array_agg(j.account_id order by j.created_at, j.account_id), '{}')
    from public.feed_book_joins j
   where j.post_id = p_post
     and j.chat_dismissed_at is null
     and public.buddy_group_invited(p_post, j.account_id);
$$;

revoke all on function public.group_invitees(uuid) from public, anon, authenticated;

-- group.invitation {post_id, conversation_id} to every member in p_members (null conversation: looked up). The payload says
-- nothing the member could not read from inbox(); the client reads it again. Internal.
create or replace function public.group_invitation_changed(p_post uuid, p_conversation uuid, p_members uuid[])
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_conv uuid := p_conversation;
  v_member uuid;
begin
  if v_conv is null then
    select g.conversation_id into v_conv from public.chat_groups g where g.source_post_id = p_post;
    if v_conv is null then
      return;
    end if;
  end if;
  for v_member in select distinct m from unnest(coalesce(p_members, '{}')) m where m is not null loop
    perform realtime.send(jsonb_build_object('post_id', p_post, 'conversation_id', v_conv),
                          'group.invitation', public.member_topic(v_member), true);
  end loop;
end;
$$;

revoke all on function public.group_invitation_changed(uuid, uuid, uuid[]) from public, anon, authenticated;

-- As in 20270508120000_chat_groups_from_call.sql, plus the nudge to the invited.
create or replace function public.create_buddy_group(p_post uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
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
$$;

create or replace function public.set_book_chat(p_post uuid, p_open boolean)
returns boolean
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_group public.chat_groups;
  v_author uuid;
  v_invited uuid[];
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_open is null then
    raise exception 'book_chat_open_required' using errcode = 'check_violation';
  end if;
  perform public.book_chat_lock(p_post);
  select p.author_id into v_author from public.feed_posts p
    join public.feed_book_posts b on b.post_id = p.id and b.status = 'buddy' where p.id = p_post;
  if v_author is null or not public.feed_post_visible(p_post) then
    raise exception 'feed_post_unavailable' using errcode = 'no_data_found';
  end if;
  if v_author <> v_uid then
    raise exception 'book_chat_author_only' using errcode = 'check_violation';
  end if;
  select g.* into v_group from public.chat_groups g where g.source_post_id = p_post;
  if v_group.conversation_id is null then
    raise exception 'group_unavailable' using errcode = 'check_violation';
  end if;
  perform public.group_lock(v_group.conversation_id);
  if v_group.entry_closed = p_open then
    -- Closing: the ones invited now are told after the update that the invitation lapsed; opening: the ones it brings back.
    if not p_open then
      v_invited := public.group_invitees(p_post);
    end if;
    update public.chat_groups set entry_closed = not p_open where conversation_id = v_group.conversation_id;
    perform public.group_system_line(v_group.conversation_id,
                                     case when p_open then 'call_chat_opened' else 'call_chat_closed' end, v_uid, null);
    perform public.group_changed(v_group.conversation_id);
    perform public.group_invitation_changed(p_post, v_group.conversation_id,
                                            case when p_open then public.group_invitees(p_post) else v_invited end);
  end if;
  return p_open;
end;
$$;

create or replace function public.join_book_read(p_post uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_author uuid;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.feed_book_posts b where b.post_id = p_post and b.status = 'buddy')
     or not public.feed_post_visible(p_post) then
    raise exception 'feed_post_unavailable' using errcode = 'no_data_found';
  end if;
  if public.profile_hidden(v_uid) then
    raise exception 'feed_author_hidden' using errcode = 'check_violation';
  end if;
  select p.author_id into v_author from public.feed_posts p where p.id = p_post;
  if v_author = v_uid then
    raise exception 'feed_book_own' using errcode = 'check_violation';
  end if;
  perform public.book_chat_lock(p_post);
  insert into public.feed_book_joins (post_id, account_id) values (p_post, v_uid) on conflict do nothing;
  -- A join after the group exists is an invitation for her (her other devices; the first device reads feed_book itself).
  perform public.group_invitation_changed(p_post, null, array[v_uid]);
  return public.feed_book(p_post);
end;
$$;
