-- A group from a call (docs/plans/groups.md, G6, D1, D15–D17, D24):
--   feed_book_joins.chat_dismissed_at  „Nicht jetzt“ (and an answered „Beitreten“): the one stored bit of an invitation
--   buddy_group_invited(post, member)  the derived invitation: joined (or the call's author), an open group (D17), not an
--                                      active member, not removed, nobody blocked, banned or hidden
--   create_buddy_group(post)           the author, once somebody is dabei: the group (her as admin, history all), the line
--                                      call_group_created, the first buddy read (the seam group_first_buddy_read, G11) and one
--                                      group_invite push per invited joiner (group_invite_enqueue, G5); idempotent
--   join_buddy_group(post)             an invited member comes in (idempotent, the cap, book_chat_closed); „Gruppenchat beitreten“
--   dismiss_buddy_group_invite(post)   „Nicht jetzt“ on her own join row
--   preview_buddy_group(post)          what the prompt shows: the book, who opened it, the first members in
--   set_book_chat(post, open)          the author closes the door for new readers (chat_groups.entry_closed) and opens it again
--   leave_book_read(post)              also leaves the group; join_book_read takes the call's lock, nothing else changes
--   feed_book(post)                    + group_id, in_group, invited, group_open; feed_book_joiners + in_chat (the author's eyes only)
--   chat_groups.source_post_id → null  the line call_gone (a trigger: the post's deletion, by her, the Orga or her account)
--   inbox() / inbox_summary()          the open invitations (rows beside the requests; the tab's dot)
-- A hot table (feed_book_joins is small, chat_groups and messages are not): lock_timeout, and nothing slow.

set lock_timeout = '3s';
set statement_timeout = '60s';

alter table public.feed_book_joins add column chat_dismissed_at timestamptz;

comment on column public.feed_book_joins.chat_dismissed_at is
  'Her „Nicht jetzt“ (also set when she joined the call''s group): the invitation''s row in Friends and its dot go away, the button '
  'on the call stays. Says nothing to anybody else. The invitation itself is derived (buddy_group_invited), not stored.';

-- ------------------------------------------------------------------- the derived invitation

-- Whether p_member is invited to the group of call p_post: she joined the read (the author: she made it), the call has a group
-- that takes new readers (D17; the author may always come back), she is not an active member, an admin did not remove her,
-- nobody is blocked between her and the author, and she is complete, not banned and not a hidden admin. Internal.
create or replace function public.buddy_group_invited(p_post uuid, p_member uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select exists (
    select 1
      from public.chat_groups g
      join public.feed_posts fp on fp.id = g.source_post_id
     where g.source_post_id = p_post
       and (not g.entry_closed or fp.author_id = p_member)
       and (fp.author_id = p_member
            or exists (select 1 from public.feed_book_joins j where j.post_id = p_post and j.account_id = p_member))
       and not exists (select 1 from public.chat_group_members m
                        where m.conversation_id = g.conversation_id and m.member_id = p_member
                          and (m.left_at is null or m.left_reason = 'removed'))
       and public.profile_is_complete(p_member)
       and not public.is_banned(p_member)
       and not public.profile_hidden(p_member)
       and not public.blocked_between(fp.author_id, p_member));
$$;

comment on function public.buddy_group_invited(uuid, uuid) is
  'The derived invitation to a call''s group (D24): joined the read (or the call''s author), an open group (entry_closed false; '
  'the author may always return), not an active member, not removed, no block with the author, complete, not banned, not hidden. '
  'Not callable by members (asked about another it would reveal a block).';

revoke all on function public.buddy_group_invited(uuid, uuid) from public, anon, authenticated;

-- The seam G11 fills: the call's first buddy read, made with the group (buddy_reads.source_post_id, the book, no chapters yet).
-- Nothing yet: buddy reads are a later package. Internal.
create or replace function public.group_first_buddy_read(p_conversation uuid, p_post uuid)
returns void
language sql
security definer
set search_path = public, pg_catalog
as $$
  select;
$$;

revoke all on function public.group_first_buddy_read(uuid, uuid) from public, anon, authenticated;

-- The call's lock, taken by everything that decides who is in or invited (the creation, a join, a leave, a „Ich bin dabei“).
create or replace function public.book_chat_lock(p_post uuid)
returns void
language sql
security definer
set search_path = public, pg_catalog
as $$
  select pg_advisory_xact_lock(hashtextextended('book_chat:' || p_post::text, 0));
$$;

revoke all on function public.book_chat_lock(uuid) from public, anon, authenticated;

-- ------------------------------------------------------------------- create_buddy_group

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
  return v_conv;
end;
$$;

comment on function public.create_buddy_group(uuid) is
  'The author of a buddy-read call makes its group once somebody is dabei: she is admin, history is all, the first line is '
  'call_group_created, the first buddy read is made (seam: group_first_buddy_read), one group_invite push per joiner she may see; '
  'nobody is added. Idempotent: a second call returns the same conversation. Raises not_signed_in, feed_post_unavailable (not '
  'hers, not a call, hidden by the Orga), group_not_allowed, group_member_hidden, call_needs_joiner.';

revoke all on function public.create_buddy_group(uuid) from public, anon;
grant execute on function public.create_buddy_group(uuid) to authenticated;

-- ------------------------------------------------------------------- join_buddy_group

create or replace function public.join_buddy_group(p_post uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_group public.chat_groups;
  v_author uuid;
  v_row public.chat_group_members;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  perform public.book_chat_lock(p_post);

  if not exists (select 1 from public.feed_book_posts b where b.post_id = p_post and b.status = 'buddy')
     or not public.feed_post_visible(p_post) then
    raise exception 'feed_post_unavailable' using errcode = 'no_data_found';
  end if;
  select g.* into v_group from public.chat_groups g where g.source_post_id = p_post;
  if v_group.conversation_id is null then
    raise exception 'group_unavailable' using errcode = 'check_violation';
  end if;
  select p.author_id into v_author from public.feed_posts p where p.id = p_post;

  perform public.group_lock(v_group.conversation_id);
  -- In already (another device, a second tap): the same answer.
  if public.group_member_active(v_group.conversation_id, v_uid) then
    return v_group.conversation_id;
  end if;
  if v_uid <> v_author
     and not exists (select 1 from public.feed_book_joins j where j.post_id = p_post and j.account_id = v_uid) then
    raise exception 'book_join_first' using errcode = 'check_violation';
  end if;
  if not public.profile_is_complete(v_uid) or public.is_banned(v_uid) then
    raise exception 'group_not_allowed' using errcode = 'check_violation';
  end if;
  if public.profile_hidden(v_uid) then
    raise exception 'group_member_hidden' using errcode = 'check_violation';
  end if;
  select m.* into v_row from public.chat_group_members m
   where m.conversation_id = v_group.conversation_id and m.member_id = v_uid;
  if v_row.member_id is not null and v_row.left_reason = 'removed' then
    raise exception 'book_chat_removed' using errcode = 'check_violation';
  end if;
  if v_uid <> v_author and v_group.entry_closed then
    raise exception 'book_chat_closed' using errcode = 'check_violation';
  end if;
  if (select count(*) from public.chat_group_members m
       where m.conversation_id = v_group.conversation_id and m.left_at is null) >= 30 then
    raise exception 'group_full' using errcode = 'check_violation';
  end if;

  -- Coming back is an update with a new joined_at; added_by stays null (she came in herself: no „hinzugefügt“ push).
  if v_row.member_id is null then
    insert into public.chat_group_members (conversation_id, member_id, role, added_by, joined_at, last_read_at)
    values (v_group.conversation_id, v_uid, 'member', null, clock_timestamp(), clock_timestamp());
  else
    update public.chat_group_members m
       set left_at = null, left_reason = null, added_by = null, role = 'member', joined_at = clock_timestamp(),
           last_read_at = clock_timestamp()
     where m.conversation_id = v_group.conversation_id and m.member_id = v_uid;
  end if;
  update public.feed_book_joins set chat_dismissed_at = now() where post_id = p_post and account_id = v_uid;
  perform public.group_system_line(v_group.conversation_id, 'group_joined', null, v_uid);
  perform public.group_changed(v_group.conversation_id);
  return v_group.conversation_id;
end;
$$;

comment on function public.join_buddy_group(uuid) is
  'An invited member comes into a call''s group (idempotent): she said „Ich bin dabei“ (the author: it is hers), was not removed, '
  'the group takes new readers (D17; not for the author), fewer than 30 are in; the others read „… ist dazugekommen.“. '
  'Returns the conversation. Raises not_signed_in, feed_post_unavailable (also a post hidden by the Orga), group_unavailable (no '
  'group yet), book_join_first, group_not_allowed, group_member_hidden, book_chat_removed, book_chat_closed, group_full.';

revoke all on function public.join_buddy_group(uuid) from public, anon;
grant execute on function public.join_buddy_group(uuid) to authenticated;

-- ------------------------------------------------------------------- dismiss_buddy_group_invite

create or replace function public.dismiss_buddy_group_invite(p_post uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  update public.feed_book_joins set chat_dismissed_at = now()
   where post_id = p_post and account_id = auth.uid();
end;
$$;

comment on function public.dismiss_buddy_group_invite(uuid) is
  '„Nicht jetzt“: sets chat_dismissed_at on her own join row, so the invitation''s row in Friends and its dot go away; the button '
  'on the call stays. Nothing to dismiss is fine. Raises not_signed_in.';

revoke all on function public.dismiss_buddy_group_invite(uuid) from public, anon;
grant execute on function public.dismiss_buddy_group_invite(uuid) to authenticated;

-- ------------------------------------------------------------------- preview_buddy_group

-- What the prompt (g18) shows to somebody invited: {conversation_id, title, book {title, author, cover}, opened_by
-- {id, name, avatar_path, updated_at}, member_count, faces [{id, name, avatar_path, updated_at}] (first three she may see,
-- not the author)}. Null unless she is invited or already in.
create or replace function public.preview_buddy_group(p_post uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_group public.chat_groups;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  select g.* into v_group from public.chat_groups g where g.source_post_id = p_post;
  if v_group.conversation_id is null
     or not public.feed_post_visible(p_post)
     or not (public.buddy_group_invited(p_post, v_uid) or public.group_member_active(v_group.conversation_id, v_uid)) then
    return null;
  end if;
  return jsonb_build_object(
    'conversation_id', v_group.conversation_id,
    'title', v_group.title,
    'book', v_group.book,
    'opened_by', (select jsonb_build_object('id', pr.id, 'name', pr.name, 'avatar_path', pr.avatar_path,
                                            'updated_at', pr.updated_at)
                    from public.feed_posts fp join public.profiles pr on pr.id = fp.author_id
                   where fp.id = p_post),
    'member_count', (select count(*)::int from public.chat_group_members m
                      where m.conversation_id = v_group.conversation_id and m.left_at is null
                        and m.member_id <> v_uid
                        and public.visible_between(v_uid, m.member_id)
                        and not public.blocked_between(v_uid, m.member_id)
                        and (not public.profile_hidden(m.member_id))
                        and m.member_id <> (select fp.author_id from public.feed_posts fp where fp.id = p_post)),
    'faces', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'avatar_path', x.avatar_path, 'updated_at', x.updated_at)
                       order by x.joined_at, x.id)
        from (select pr.id, pr.name, pr.avatar_path, pr.updated_at, m.joined_at
                from public.chat_group_members m
                join public.profiles pr on pr.id = m.member_id
               where m.conversation_id = v_group.conversation_id and m.left_at is null
                 and m.member_id <> v_uid
                 and public.visible_between(v_uid, m.member_id)
                 and not public.blocked_between(v_uid, m.member_id)
                 and not public.profile_hidden(m.member_id)
                 and m.member_id <> (select fp.author_id from public.feed_posts fp where fp.id = p_post)
               order by m.joined_at, m.member_id
               limit 3) x), '[]'::jsonb));
end;
$$;

comment on function public.preview_buddy_group(uuid) is
  'The prompt''s content for a call''s group she is invited to (or is in): conversation_id, title, book, opened_by, member_count '
  '(the others she may see, the author not counted) and the first three faces; null otherwise. Raises not_signed_in.';

revoke all on function public.preview_buddy_group(uuid) from public, anon;
grant execute on function public.preview_buddy_group(uuid) to authenticated;

-- ------------------------------------------------------------------- set_book_chat (D17)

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
    update public.chat_groups set entry_closed = not p_open where conversation_id = v_group.conversation_id;
    perform public.group_system_line(v_group.conversation_id,
                                     case when p_open then 'call_chat_opened' else 'call_chat_closed' end, v_uid, null);
    perform public.group_changed(v_group.conversation_id);
  end if;
  return p_open;
end;
$$;

comment on function public.set_book_chat(uuid, boolean) is
  'The call''s author closes (p_open false) or opens its group for new readers (D17): open invitations lapse and a later „Ich bin '
  'dabei“ brings none while closed; the group stays writable. Reopening brings the invitations back without a push. A system '
  'line tells the members. Returns the new state. Raises not_signed_in, feed_post_unavailable, book_chat_author_only, '
  'group_unavailable (no group yet), book_chat_open_required.';

revoke all on function public.set_book_chat(uuid, boolean) from public, anon;
grant execute on function public.set_book_chat(uuid, boolean) to authenticated;

-- ------------------------------------------------------------------- the call and the read

-- As in 20270420120000_feed_book_posts.sql, plus the call's lock (a join at the same moment as the creation is either in the
-- list the creation invites or a later joiner, never both).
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
  return public.feed_book(p_post);
end;
$$;

-- As in 20270420120000_feed_book_posts.sql, plus: taking „Ich bin dabei“ back leaves the group (group_left, her admin role
-- passes on as in leave_group). Her own row goes whether or not she can still read the post.
create or replace function public.leave_book_read(p_post uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_conv uuid;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  perform public.book_chat_lock(p_post);
  delete from public.feed_book_joins where post_id = p_post and account_id = v_uid;
  select g.conversation_id into v_conv from public.chat_groups g
   where g.source_post_id = p_post
     and exists (select 1 from public.chat_group_members m
                  where m.conversation_id = g.conversation_id and m.member_id = v_uid and m.left_at is null);
  if v_conv is not null then
    perform public.leave_group(v_conv);
  end if;
  if not exists (select 1 from public.feed_book_posts b where b.post_id = p_post and b.status = 'buddy')
     or not public.feed_post_visible(p_post) then
    return null;
  end if;
  return public.feed_book(p_post);
end;
$$;

comment on function public.leave_book_read(uuid) is
  'The caller takes back her join of a buddy read and leaves the call''s group with it (a group_left line): her own row goes even '
  'when she can no longer read the post. Returns feed_book, or null when she cannot read the post or it is no call. Raises not_signed_in.';

-- The joiners: + in_chat, for the call's author only (D24: she sees „im Chat“ after each joiner who is in, nothing after the others).
create or replace function public.feed_book_joiners(p_post uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_conv uuid;
  v_mine boolean;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.feed_book_posts b where b.post_id = p_post and b.status = 'buddy')
     or not public.feed_post_visible(p_post) then
    raise exception 'feed_post_unavailable' using errcode = 'no_data_found';
  end if;
  select exists (select 1 from public.feed_posts p where p.id = p_post and p.author_id = v_uid) into v_mine;
  select g.conversation_id into v_conv from public.chat_groups g where g.source_post_id = p_post;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', pr.id, 'name', pr.name, 'avatar_path', pr.avatar_path,
                                        'updated_at', pr.updated_at, 'joined_at', j.created_at)
                     || case when v_mine and v_conv is not null
                             then jsonb_build_object('in_chat', public.group_member_active(v_conv, pr.id))
                             else '{}'::jsonb end
                     order by j.created_at, j.account_id)
      from public.feed_book_joins_readable(p_post) j
      join public.profiles pr on pr.id = j.account_id), '[]'::jsonb);
end;
$$;

comment on function public.feed_book_joiners(uuid) is
  'Who joined a buddy read she may read, whom she may see: [{id, name, avatar_path, updated_at, joined_at}], in the order they '
  'joined; for the call''s author with a group also in_chat (the joiner is in it). Raises feed_post_unavailable (missing, not '
  'visible, not a buddy read), not_signed_in.';

-- ------------------------------------------------------------------- feed_book

-- As in 20270420120000_feed_book_posts.sql, plus the group: group_id (when the call has one), in_group, invited (the derived
-- invitation, D24) and group_open (a group that takes new readers, D17).
create or replace function public.feed_book(p_post uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_book public.feed_book_posts;
  v_count integer;
  v_faces jsonb;
  v_group public.chat_groups;
begin
  if v_uid is null or not public.feed_post_visible(p_post) then
    return null;
  end if;
  select * into v_book from public.feed_book_posts b where b.post_id = p_post;
  if not found then
    return null;
  end if;
  select g.* into v_group from public.chat_groups g where g.source_post_id = p_post;
  select count(*)::int,
         coalesce(jsonb_agg(jsonb_build_object('id', pr.id, 'name', pr.name, 'avatar_path', pr.avatar_path,
                                               'updated_at', pr.updated_at)
                            order by x.n) filter (where x.n <= 3), '[]'::jsonb)
    into v_count, v_faces
    from (select r.account_id, row_number() over (order by r.created_at, r.account_id) as n
            from public.feed_book_joins_readable(p_post) r) x
    join public.profiles pr on pr.id = x.account_id;
  return jsonb_build_object(
    'status', v_book.status,
    'title', v_book.book_title,
    'author', v_book.book_author,
    'cover', v_book.book_cover,
    'isbn', v_book.book_isbn,
    'blurb', v_book.book_blurb,
    'progress_page', v_book.progress_page,
    'page_count', v_book.page_count,
    'rating', v_book.rating,
    'verdict', v_book.verdict,
    'starts_on', v_book.starts_on,
    'quote', v_book.quote,
    'quote_page', v_book.quote_page,
    'joined', exists (select 1 from public.feed_book_joins j where j.post_id = p_post and j.account_id = v_uid),
    'join_count', v_count,
    'joiners', v_faces,
    'group_id', v_group.conversation_id,
    'in_group', v_group.conversation_id is not null and public.group_member_active(v_group.conversation_id, v_uid),
    'invited', v_group.conversation_id is not null and public.buddy_group_invited(p_post, v_uid),
    'group_open', v_group.conversation_id is not null and not v_group.entry_closed);
end;
$$;

comment on function public.feed_book(uuid) is
  'The book of a book post she may read: {status, title, author, cover, isbn, blurb, progress_page, page_count, rating, '
  'verdict, starts_on, quote, quote_page, joined, join_count, joiners [first three {id, name, avatar_path, updated_at}], '
  'group_id (the call''s group, if any), in_group, invited (D24), group_open (D17)}; null for another kind and for a post she '
  'may not read.';

-- ------------------------------------------------------------------- the call is gone

-- chat_groups.source_post_id goes null when the post is deleted (by her, by the Orga, with her account): the group stays and says so.
create or replace function public.chat_groups_call_gone()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if exists (select 1 from public.conversations c where c.id = new.conversation_id) then
    perform public.group_system_line(new.conversation_id, 'call_gone', null, null);
  end if;
  return null;
exception when foreign_key_violation then
  return null;
end;
$$;

revoke all on function public.chat_groups_call_gone() from public, anon, authenticated;

create trigger chat_groups_call_gone
  after update of source_post_id on public.chat_groups
  for each row
  when (old.source_post_id is not null and new.source_post_id is null)
  execute function public.chat_groups_call_gone();

-- ------------------------------------------------------------------- Friends

-- As in 20270507120000_group_message_reports.sql (last_hidden, G8), plus the open invitations: `invitations` [{post_id, conversation_id, title, book_title,
-- book_author, book_cover, author_id, author_name, author_avatar_path, author_updated_at, created_at}], newest first.
create or replace function public.inbox()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_conversations jsonb;
  v_incoming jsonb;
  v_outgoing jsonb;
  v_invitations jsonb;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  select coalesce(jsonb_agg(x.j order by x.at desc, x.id), '[]'::jsonb)
    into v_conversations
    from (
      select to_jsonb(r) || jsonb_build_object('kind', 'direct') as j, r.last_message_at as at, r.conversation_id as id
        from (
          select v.id as conversation_id,
                 p.id as member_id, p.name, p.avatar_path, p.updated_at,
                 coalesce(a.is_host, false) as is_host,
                 public.conversation_departed(v) as departed,
                 v.last_message_at,
                 l.kind as last_kind,
                 l.media_kind as last_media_kind,
                 case when l.kind = 'book' then l.book end as last_book,
                 case when l.kind = 'text' then left(l.body, 200)
                      when l.kind = 'system' then l.body end as last_body,
                 l.created_at as last_at,
                 coalesce(l.sender_id = v_uid, false) as last_mine,
                 (select count(*)::int from public.messages u
                   where u.conversation_id = v.id and u.kind <> 'system'
                     and u.sender_id is distinct from v_uid and u.read_at is null) as unread
            from public.conversations v
            left join public.profiles p on p.id = public.conversation_partner(v.id)
            left join public.accounts a on a.id = p.id
            left join lateral (
              select m.kind, m.body, m.created_at, m.sender_id, m.media_kind, m.book from public.messages m
               where m.conversation_id = v.id
               order by m.created_at desc, m.id desc limit 1) l on true
           -- Hers to write into (connected or the host's, visible both ways), or
           -- departed and hers to read.
           where v_uid in (v.member_a, v.member_b)
             and public.conversation_party(v.id)
        ) r
      union all
      select jsonb_build_object(
               'kind', 'group',
               'conversation_id', g.conversation_id,
               'title', g.title,
               'photo_path', g.photo_path,
               'book_cover', g.book ->> 'cover',
               'faces', f.faces,
               'member_count', f.n,
               'last_message_at', coalesce(l.created_at, g.created_at),
               'last_kind', l.kind,
               'last_media_kind', l.media_kind,
               'last_book', case when l.kind = 'book' then l.book end,
               'last_body', case when l.kind = 'text' then left(l.body, 200)
                                 when l.kind = 'system' then l.body end,
               'last_at', l.created_at,
               'last_mine', coalesce(l.sender_id = v_uid, false),
               'last_hidden', l.hidden_at is not null,
               'last_sender_id', l.sender_id,
               'last_sender_name', split_part(sp.name, ' ', 1),
               'last_actor_id', l.actor_id,
               'last_actor_name', split_part(ap.name, ' ', 1),
               'last_subject_id', l.subject_id,
               'last_subject_name', split_part(bp.name, ' ', 1),
               'unread', u.n,
               'muted', coalesce(me.muted_until > now(), false)) as j,
             coalesce(l.created_at, g.created_at) as at,
             g.conversation_id as id
        from public.chat_group_members me
        join public.chat_groups g on g.conversation_id = me.conversation_id
        left join lateral (
          select (public.message_as_read(r)).* from public.group_messages_readable(g.conversation_id, null, null, null, 1) r) l on true
        left join public.profiles sp on sp.id = l.sender_id
        left join public.profiles ap on ap.id = l.actor_id
        left join public.profiles bp on bp.id = l.subject_id
        join public.conversations cv on cv.id = g.conversation_id
        cross join lateral (
          -- A cursor at or after the conversation's newest message (hidden ones included): nothing to count, and the
          -- read of the window is spared. Otherwise counted up to the cap, inside the one rule.
          select case when me.last_read_at >= cv.last_message_at then 0
                      else (select count(*)::int
                              from public.group_messages_readable(g.conversation_id, p_after => me.last_read_at,
                                     p_limit => 100, p_not_by => v_uid, p_no_system => true)) end as n) u
        cross join lateral (
          select count(*)::int as n,
                 coalesce(to_jsonb((array_agg(jsonb_build_object(
                          'id', p.id, 'name', p.name, 'avatar_path', p.avatar_path, 'updated_at', p.updated_at)
                        order by x.joined_at, p.name, p.id) filter (where p.id <> v_uid))[1:2]), '[]'::jsonb) as faces
            from public.chat_group_members x
            join public.profiles p on p.id = x.member_id
           where x.conversation_id = g.conversation_id and x.left_at is null
             and public.visible_between(v_uid, x.member_id)
             and (x.member_id = v_uid or not public.profile_hidden(x.member_id))) f
       where me.member_id = v_uid and me.left_at is null
         and public.group_member_active(me.conversation_id, me.member_id)
    ) x;

  select coalesce(jsonb_agg(row_to_json(r)::jsonb order by r.requested_at desc, r.connection_id), '[]')
    into v_incoming
    from (
      select c.id as connection_id, p.id as member_id, p.name, p.avatar_path, p.updated_at, p.city,
             a.is_host, c.created_at as requested_at
        from public.connections c
        join public.profiles p on p.id = c.requester_id
        join public.accounts a on a.id = p.id
       where c.addressee_id = v_uid
         and public.connection_view(c, v_uid) = 'incoming'
         and public.visible_between(v_uid, p.id)
    ) r;

  select coalesce(jsonb_agg(row_to_json(r)::jsonb order by r.requested_at desc, r.connection_id), '[]')
    into v_outgoing
    from (
      select c.id as connection_id, p.id as member_id, p.name, p.avatar_path, p.updated_at, p.city,
             a.is_host, c.created_at as requested_at
        from public.connections c
        join public.profiles p on p.id = c.addressee_id
        join public.accounts a on a.id = p.id
       where c.requester_id = v_uid
         and public.connection_view(c, v_uid) = 'requested'
         and public.visible_between(v_uid, p.id)
    ) r;

  select coalesce(jsonb_agg(jsonb_build_object(
                    'post_id', j.post_id,
                    'conversation_id', g.conversation_id,
                    'title', g.title,
                    'book_title', g.book ->> 'title',
                    'book_author', g.book ->> 'author',
                    'book_cover', g.book ->> 'cover',
                    'author_id', pr.id, 'author_name', pr.name, 'author_avatar_path', pr.avatar_path,
                    'author_updated_at', pr.updated_at,
                    'created_at', g.created_at)
                  order by g.created_at desc, j.post_id), '[]'::jsonb)
    into v_invitations
    from public.feed_book_joins j
    join public.chat_groups g on g.source_post_id = j.post_id
    join public.feed_posts fp on fp.id = j.post_id
    join public.profiles pr on pr.id = fp.author_id
   where j.account_id = v_uid
     and j.chat_dismissed_at is null
     and public.buddy_group_invited(j.post_id, v_uid)
     and public.feed_visible_to(j.post_id, v_uid);

  return jsonb_build_object(
    'conversations', v_conversations,
    'incoming', v_incoming,
    'outgoing', v_outgoing,
    -- A call's open invitations (G6, D24): rows beside the requests, derived (buddy_group_invited), not dismissed.
    'invitations', v_invitations,
    'unread_total', (select coalesce(sum((e ->> 'unread')::int), 0)
                       from jsonb_array_elements(v_conversations) e
                      where not coalesce((e ->> 'muted')::boolean, false))
  );
end;
$$;

-- As in 20270503120000_chat_groups_around.sql, plus open_invitations: the call's invitations she has not answered (the tab's dot).
drop function public.inbox_summary();

create function public.inbox_summary()
returns table (unread_total integer, unread_conversations integer, incoming_requests integer, open_invitations integer)
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  with visible as (
    select v.id
      from public.conversations v
     where auth.uid() in (v.member_a, v.member_b)
       and public.conversation_party(v.id)
  ), unread as (
    select m.conversation_id, count(*)::int as n
      from public.messages m
     where m.conversation_id in (select id from visible)
       and m.kind <> 'system' and m.sender_id is distinct from auth.uid() and m.read_at is null
     group by m.conversation_id
  ), group_unread as (
    select x.conversation_id, x.n
      from (
        select me.conversation_id,
               case when me.last_read_at >= (select cv.last_message_at from public.conversations cv where cv.id = me.conversation_id)
                    then 0
                    else (select count(*)::int
                            from public.group_messages_readable(me.conversation_id, p_after => me.last_read_at, p_limit => 100,
                                                                p_not_by => auth.uid(), p_no_system => true)) end as n
          from public.chat_group_members me
         where me.member_id = auth.uid() and me.left_at is null
           and not coalesce(me.muted_until > now(), false)
           and public.group_member_active(me.conversation_id, me.member_id)) x
     where x.n > 0
  ), counted as (
    select * from unread union all select * from group_unread
  )
  select coalesce((select sum(n)::int from counted), 0),
         (select count(*)::int from counted),
         (select count(*)::int from public.connections c
           where c.addressee_id = auth.uid()
             and public.connection_view(c, auth.uid()) = 'incoming'
             and public.visible_between(auth.uid(), c.requester_id)),
         (select count(*)::int from public.feed_book_joins j
           where j.account_id = auth.uid()
             and j.chat_dismissed_at is null
             and public.buddy_group_invited(j.post_id, auth.uid())
             and public.feed_visible_to(j.post_id, auth.uid()));
$$;

comment on function public.inbox_summary() is
  'The tab''s numbers: unread_total and unread_conversations (1:1 and groups that are not muted), incoming_requests, and '
  'open_invitations (a call''s group she is invited to and has not answered).';

revoke all on function public.inbox_summary() from public, anon;
grant execute on function public.inbox_summary() to authenticated;
