set lock_timeout = '3s';

-- Communities, part 2 (docs/plans/chat-list-and-communities.md, C1/C2/C4/C5/C6; M-C D5): the read and moderation side.
--   communities()              discovery: public communities, joined first, then recent activity; no roster or text
--   community_public(uuid)     the public preview of one community (non-member allowed)
--   group_photo_readable(name) a public community's picture is readable by any complete, unbanned, visible member
--   group_info(conv)           + visibility, description, the caller's notify (old keys and order unchanged)
--   push_wanted(...)           only group_message checks chat_group_members.notify; added/invite/chapter_reply unchanged
--   buddy reads                no read is created or managed in a public community (community_not_allowed); reads
--                              of a community return none
--   admin_group_stats()        + communities, communities_last_30_days, community_members beside the four counts
--   inbox()                    group rows carry visibility (D3's definition, nothing else changed)
--
-- Additive functions only; existing rows untouched.

-- ------------------------------------------------------------------ communities

-- Discovery: every public community, joined first, then by the last message (nulls last), then newest and id.
-- No roster, no former members, no message text; a signed-in, complete, unbanned, non-hidden member reads it.
create or replace function public.communities()
returns table (
  conversation_id uuid,
  title text,
  description text,
  photo_path text,
  member_count integer,
  created_at timestamptz,
  last_message_at timestamptz,
  joined boolean)
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if not public.profile_is_complete(v_uid) or public.is_banned(v_uid) then
    raise exception 'group_not_allowed' using errcode = 'check_violation';
  end if;
  if public.profile_hidden(v_uid) then
    raise exception 'group_member_hidden' using errcode = 'check_violation';
  end if;

  return query
  select x.conversation_id, x.title, x.description, x.photo_path, x.member_count,
         x.created_at, x.last_message_at, x.joined
    from (
      select g.conversation_id,
             g.title,
             g.description,
             g.photo_path,
             (select count(*)::int from public.chat_group_members m
               where m.conversation_id = g.conversation_id and m.left_at is null) as member_count,
             g.created_at,
             (select max(lm.created_at) from public.messages lm
               where lm.conversation_id = g.conversation_id) as last_message_at,
             exists (select 1 from public.chat_group_members m
                      where m.conversation_id = g.conversation_id and m.member_id = v_uid
                        and m.left_at is null) as joined
        from public.chat_groups g
       where g.visibility = 'public') x
   order by x.joined desc, x.last_message_at desc nulls last, x.created_at desc, x.conversation_id;
end;
$$;

revoke all on function public.communities() from public, anon;
grant execute on function public.communities() to authenticated;

-- The public preview of one community: the same fields, whether or not the caller is a member; no row for a
-- private group or an unknown id.
create or replace function public.community_public(p_conversation uuid)
returns table (
  conversation_id uuid,
  title text,
  description text,
  photo_path text,
  member_count integer,
  created_at timestamptz,
  last_message_at timestamptz,
  joined boolean)
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if not public.profile_is_complete(v_uid) or public.is_banned(v_uid) then
    raise exception 'group_not_allowed' using errcode = 'check_violation';
  end if;
  if public.profile_hidden(v_uid) then
    raise exception 'group_member_hidden' using errcode = 'check_violation';
  end if;

  return query
  select x.conversation_id, x.title, x.description, x.photo_path, x.member_count,
         x.created_at, x.last_message_at, x.joined
    from (
      select g.conversation_id,
             g.title,
             g.description,
             g.photo_path,
             (select count(*)::int from public.chat_group_members m
               where m.conversation_id = g.conversation_id and m.left_at is null) as member_count,
             g.created_at,
             (select max(lm.created_at) from public.messages lm
               where lm.conversation_id = g.conversation_id) as last_message_at,
             exists (select 1 from public.chat_group_members m
                      where m.conversation_id = g.conversation_id and m.member_id = v_uid
                        and m.left_at is null) as joined
        from public.chat_groups g
       where g.conversation_id = p_conversation and g.visibility = 'public') x;
end;
$$;

revoke all on function public.community_public(uuid) from public, anon;
grant execute on function public.community_public(uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.group_photo_readable(p_name text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select auth.uid() is not null
     and public.group_photo_conversation(p_name) is not null
     and (public.group_member_active(public.group_photo_conversation(p_name), auth.uid())
          -- A public community's picture is its public face: any complete, unbanned, visible member may sign it.
          or (exists (select 1 from public.chat_groups g
                       where g.conversation_id = public.group_photo_conversation(p_name)
                         and g.visibility = 'public')
              and public.profile_is_complete(auth.uid())
              and not public.is_banned(auth.uid())
              and not public.profile_hidden(auth.uid())));
$function$
;

CREATE OR REPLACE FUNCTION public.group_info(p_conversation uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_me public.chat_group_members;
  v_group public.chat_groups;
  v_members jsonb;
  v_former jsonb;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if not public.group_member_active(p_conversation, v_uid) then
    raise exception 'group_unavailable' using errcode = 'check_violation';
  end if;

  select * into v_me from public.chat_group_members m
   where m.conversation_id = p_conversation and m.member_id = v_uid;
  select * into v_group from public.chat_groups g where g.conversation_id = p_conversation;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', p.id, 'name', p.name, 'avatar_path', p.avatar_path, 'updated_at', p.updated_at,
           'role', m.role, 'joined_at', m.joined_at)
         order by m.joined_at, p.name, p.id), '[]'::jsonb)
    into v_members
    from public.chat_group_members m
    join public.profiles p on p.id = m.member_id
   where m.conversation_id = p_conversation
     and m.left_at is null
     and public.visible_between(v_uid, m.member_id)
     and (m.member_id = v_uid or not public.profile_hidden(m.member_id));

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', p.id, 'name', p.name, 'avatar_path', p.avatar_path, 'updated_at', p.updated_at,
           'left_reason', m.left_reason)
         order by m.left_at, p.name, p.id), '[]'::jsonb)
    into v_former
    from public.chat_group_members m
    join public.profiles p on p.id = m.member_id
   where m.conversation_id = p_conversation
     and m.left_at is not null
     and m.member_id in (select public.group_visible_members(p_conversation))
     and exists (select 1 from public.messages x
                  where x.conversation_id = p_conversation
                    and (v_group.history = 'all' or x.created_at >= v_me.joined_at)
                    and m.member_id in (x.sender_id, x.actor_id, x.subject_id));

  return jsonb_build_object(
    'conversation_id', v_group.conversation_id,
    'title', v_group.title,
    'photo_path', v_group.photo_path,
    'book', v_group.book,
    -- The call it came from, only to a member who may read the post (it may be hidden by the Orga, or gone).
    'source_post_id', case when v_group.source_post_id is not null and public.feed_post_visible(v_group.source_post_id)
                           then v_group.source_post_id end,
    'history', v_group.history,
    'entry_closed', v_group.entry_closed,
    'created_at', v_group.created_at,
    'role', v_me.role,
    'muted_until', v_me.muted_until,
    'can_manage', v_me.role = 'admin',
    'member_count', jsonb_array_length(v_members),
    'members', v_members,
    'former_members', v_former,
    'visibility', v_group.visibility,
    'description', v_group.description,
    'notify', v_me.notify);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.push_wanted(p_recipient uuid, p_actor uuid, p_kind text, p_post uuid DEFAULT NULL::uuid, p_conversation uuid DEFAULT NULL::uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select p_recipient is not null
     and not public.is_banned(p_recipient)
     and exists (select 1 from public.push_subscriptions s where s.profile_id = p_recipient)
     and case
           when p_kind in ('orga_mail_cap', 'orga_mail_fallback', 'orga_mail_failed') then
             exists (select 1 from public.accounts a
                      where a.id = p_recipient and a.role = 'admin' and a.banned_at is null)
             and coalesce((select n.orga_mail from public.notification_prefs n where n.profile_id = p_recipient), true)
           when p_kind = 'birthday' then
             exists (select 1 from public.accounts a
                      where a.id = p_recipient and a.role = 'admin' and a.banned_at is null)
             and coalesce((select n.birthdays from public.notification_prefs n where n.profile_id = p_recipient), true)
           when p_kind = 'chapter_reply' then
             p_actor is not null
             and p_conversation is not null
             and p_recipient <> p_actor
             and not public.blocked_between(p_recipient, p_actor)
             and not public.is_banned(p_actor)
             and not public.profile_hidden(p_actor)
             and exists (select 1 from public.chat_groups g where g.conversation_id = p_conversation)
             and coalesce((select n.buddy_replies from public.notification_prefs n where n.profile_id = p_recipient), true)
             and public.group_member_active(p_conversation, p_recipient)
             -- The group's mute silences it too: there is no mute per buddy read.
             and not coalesce((select m.muted_until > now()
                                 from public.chat_group_members m
                                where m.conversation_id = p_conversation and m.member_id = p_recipient), false)
           when p_kind in ('group_message', 'group_added', 'group_invite') then
             p_actor is not null
             and p_conversation is not null
             and p_recipient <> p_actor
             and not public.blocked_between(p_recipient, p_actor)
             and not public.is_banned(p_actor)
             and not public.profile_hidden(p_actor)
             and exists (select 1 from public.chat_groups g where g.conversation_id = p_conversation)
             and coalesce((select n.groups from public.notification_prefs n where n.profile_id = p_recipient), true)
             and case
                   -- Invited, not yet a member (D24); who is in already has no use for the invitation.
                   when p_kind = 'group_invite' then not public.group_member_active(p_conversation, p_recipient)
                   else public.group_member_active(p_conversation, p_recipient)
                        -- A mute silences the messages, not „you were added“; a community's own switch (notify,
                        -- false on entry) silences the messages too, never the invitation or the addition.
                        and (p_kind <> 'group_message'
                             or (coalesce((select m.notify
                                             from public.chat_group_members m
                                            where m.conversation_id = p_conversation and m.member_id = p_recipient), true)
                                 and not coalesce((select m.muted_until > now()
                                                     from public.chat_group_members m
                                                    where m.conversation_id = p_conversation and m.member_id = p_recipient), false)))
                 end
           else
             p_actor is not null
             and (p_recipient <> p_actor or p_kind = 'feed_poll_ended')
             and not public.blocked_between(p_recipient, p_actor)
             and not public.is_banned(p_actor)
             and p_kind in ('message', 'request', 'accept',
                            'feed_comment', 'feed_reply', 'feed_reaction', 'feed_poll_ended', 'feed_pinned', 'feed_friend_post')
             and coalesce((select case p_kind
                                    when 'message' then n.messages
                                    when 'request' then n.requests
                                    when 'accept'  then n.accepts
                                    when 'feed_comment' then n.feed_comments
                                    when 'feed_reply' then n.feed_replies
                                    when 'feed_reaction' then n.feed_reactions
                                    when 'feed_poll_ended' then n.feed_poll_ended
                                    when 'feed_pinned' then n.feed_pinned
                                    when 'feed_friend_post' then n.feed_friend_posts
                                  end
                             from public.notification_prefs n
                            where n.profile_id = p_recipient),
                          p_kind not in ('feed_reaction', 'feed_friend_post'))
             and (p_kind in ('message', 'request', 'accept')
                  or (p_post is not null and public.feed_visible_to(p_post, p_recipient)))
         end;
$function$
;

CREATE OR REPLACE FUNCTION public.create_buddy_read(p_conversation uuid, p_book jsonb, p_client_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_book jsonb;
  v_read public.buddy_reads;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_client_id is null then
    raise exception 'buddy_read_client_id_required' using errcode = 'check_violation';
  end if;

  -- A retry after a lost answer: the same read, before any other rule.
  select * into v_read from public.buddy_reads b where b.created_by = v_uid and b.client_id = p_client_id;
  if found then
    if v_read.conversation_id <> p_conversation then
      raise exception 'buddy_read_client_id_reused' using errcode = 'unique_violation';
    end if;
    return v_read.id;
  end if;

  perform public.group_lock(p_conversation);
  if exists (select 1 from public.chat_groups g
              where g.conversation_id = p_conversation and g.visibility = 'public') then
    raise exception 'community_not_allowed' using errcode = 'check_violation';
  end if;
  v_role := public.group_active_role(p_conversation, v_uid);
  if v_role is null then
    raise exception 'group_unavailable' using errcode = 'check_violation';
  end if;
  if v_role <> 'admin' then
    raise exception 'group_not_admin' using errcode = 'check_violation';
  end if;
  v_book := public.buddy_book_clean(p_book);
  if (select count(*) from public.buddy_reads b where b.conversation_id = p_conversation and b.status = 'active') >= 3 then
    raise exception 'buddy_read_limit' using errcode = 'check_violation';
  end if;

  insert into public.buddy_reads (conversation_id, book_title, book_author, book_cover, book_isbn, created_by, client_id)
  values (p_conversation, v_book ->> 'title', v_book ->> 'author', v_book ->> 'cover', v_book ->> 'isbn', v_uid, p_client_id)
  returning id into v_id;
  perform public.buddy_read_started_line(p_conversation, v_uid, v_id);
  perform public.buddy_read_changed(v_id);
  return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.buddy_read_manage(p_buddy_read uuid)
 RETURNS buddy_reads
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_conversation uuid;
  v_role text;
  v_read public.buddy_reads;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  select b.conversation_id into v_conversation from public.buddy_reads b where b.id = p_buddy_read;
  if v_conversation is null then
    raise exception 'buddy_read_unavailable' using errcode = 'check_violation';
  end if;
  perform public.group_lock(v_conversation);
  if exists (select 1 from public.chat_groups g
              where g.conversation_id = v_conversation and g.visibility = 'public') then
    raise exception 'community_not_allowed' using errcode = 'check_violation';
  end if;
  v_role := public.group_active_role(v_conversation, v_uid);
  if v_role is null then
    raise exception 'buddy_read_unavailable' using errcode = 'check_violation';
  end if;
  if v_role <> 'admin' then
    raise exception 'group_not_admin' using errcode = 'check_violation';
  end if;
  select * into v_read from public.buddy_reads b where b.id = p_buddy_read for update;
  if not found then
    raise exception 'buddy_read_unavailable' using errcode = 'check_violation';
  end if;
  return v_read;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.set_buddy_mark(p_buddy_read uuid, p_read_through integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_read public.buddy_reads;
  v_n integer;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  select * into v_read from public.buddy_reads b where b.id = p_buddy_read;
  if not found or not public.group_member_active(v_read.conversation_id, v_uid) then
    raise exception 'buddy_read_unavailable' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.chat_groups g
              where g.conversation_id = v_read.conversation_id and g.visibility = 'public') then
    raise exception 'community_not_allowed' using errcode = 'check_violation';
  end if;
  -- Under a share lock on the read: an archive that commits first is seen, one that comes later waits.
  select * into v_read from public.buddy_reads b where b.id = p_buddy_read for share;
  if v_read.status = 'archived' then
    raise exception 'buddy_read_archived' using errcode = 'check_violation';
  end if;
  select count(*)::integer into v_n from public.buddy_read_chapters c where c.buddy_read_id = p_buddy_read and c.kind = 'chapter';
  if p_read_through is null or p_read_through not between 0 and v_n then
    raise exception 'buddy_mark_invalid' using errcode = 'check_violation';
  end if;

  insert into public.buddy_read_marks as k (buddy_read_id, member_id, read_through)
  values (p_buddy_read, v_uid, p_read_through)
  on conflict (buddy_read_id, member_id) do update set read_through = excluded.read_through, updated_at = now()
   where k.read_through is distinct from excluded.read_through;
  if found then
    perform public.buddy_read_changed(p_buddy_read);
  end if;
  return p_read_through;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.buddy_read(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_read public.buddy_reads;
  v_me public.chat_group_members;
  v_chapters jsonb;
  v_marks jsonb;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  select * into v_read from public.buddy_reads b where b.id = p_id;
  if not found or not public.group_member_active(v_read.conversation_id, v_uid) then
    raise exception 'buddy_read_unavailable' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.chat_groups g
              where g.conversation_id = v_read.conversation_id and g.visibility = 'public') then
    raise exception 'buddy_read_unavailable' using errcode = 'check_violation';
  end if;
  select * into v_me from public.chat_group_members m
   where m.conversation_id = v_read.conversation_id and m.member_id = v_uid;

  with seen as materialized (
    select v as id from public.group_visible_members(v_read.conversation_id) v
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', c.id, 'position', c.position, 'kind', c.kind, 'title', case when c.kind = 'end' or v_me.role = 'admin'
                              or c.title ~ '^Kapitel [0-9]{1,4}(–[0-9]{1,4})?$'
                              or c.position <= coalesce((select k.read_through from public.buddy_read_marks k
                                                          where k.buddy_read_id = v_read.id and k.member_id = v_uid), 0)
                         then c.title end,
           'pages', case when c.start_page is not null
                         then jsonb_build_object('start', c.start_page, 'end', c.end_page) end,
           'count', coalesce(t.n, 0), 'unread', coalesce(t.unread, 0))
         order by c.position), '[]'::jsonb)
    into v_chapters
    from public.buddy_read_chapters c
    left join lateral (
      select count(*)::integer as n,
             (count(*) filter (where m.sender_id is distinct from v_uid
                                 and m.created_at > coalesce(cur.last_read_at, v_me.joined_at)))::integer as unread
        from public.messages m
        left join public.buddy_read_cursors cur on cur.chapter_id = c.id and cur.member_id = v_uid
       where m.chapter_id = c.id
         and (m.sender_id is null or m.sender_id in (select id from seen))
    ) t on true
   where c.buddy_read_id = p_id;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', p.id, 'name', p.name, 'avatar_path', p.avatar_path, 'updated_at', p.updated_at,
           'read_through', k.read_through)
         order by m.joined_at, p.name, p.id), '[]'::jsonb)
    into v_marks
    from public.buddy_read_marks k
    join public.chat_group_members m on m.conversation_id = v_read.conversation_id and m.member_id = k.member_id
    join public.profiles p on p.id = k.member_id
   where k.buddy_read_id = p_id
     and m.left_at is null
     and public.group_member_active(m.conversation_id, m.member_id)
     and public.visible_between(v_uid, m.member_id)
     and (m.member_id = v_uid or not public.profile_hidden(m.member_id));

  return jsonb_build_object(
    'id', v_read.id,
    'conversation_id', v_read.conversation_id,
    'status', v_read.status,
    'book', jsonb_strip_nulls(jsonb_build_object(
              'title', v_read.book_title, 'author', v_read.book_author, 'cover', v_read.book_cover, 'isbn', v_read.book_isbn)),
    -- The call it was made for, only to a member who may read the post (it may be hidden by the Orga, or gone).
    'source_post_id', case when v_read.source_post_id is not null and public.feed_post_visible(v_read.source_post_id)
                           then v_read.source_post_id end,
    'chapters_from', v_read.chapters_from,
    'created_at', v_read.created_at,
    'finished_at', v_read.finished_at,
    'archived_at', v_read.archived_at,
    'chapters', v_chapters,
    'marks', v_marks,
    'read_through', coalesce((select k.read_through from public.buddy_read_marks k
                               where k.buddy_read_id = p_id and k.member_id = v_uid), 0),
    'can_manage', v_me.role = 'admin');
end;
$function$
;

CREATE OR REPLACE FUNCTION public.group_buddy_reads(p_conversation uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_joined timestamptz;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if not public.group_member_active(p_conversation, v_uid) then
    raise exception 'group_unavailable' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.chat_groups g
              where g.conversation_id = p_conversation and g.visibility = 'public') then
    return '[]'::jsonb;
  end if;
  select m.joined_at into v_joined from public.chat_group_members m
   where m.conversation_id = p_conversation and m.member_id = v_uid;

  return coalesce((
    with seen as materialized (
      select v as id from public.group_visible_members(p_conversation) v
    )
    select jsonb_agg(jsonb_build_object(
             'id', b.id, 'status', b.status,
             'book', jsonb_strip_nulls(jsonb_build_object(
                       'title', b.book_title, 'author', b.book_author, 'cover', b.book_cover, 'isbn', b.book_isbn)),
             'source_post_id', case when b.source_post_id is not null and public.feed_post_visible(b.source_post_id)
                                    then b.source_post_id end,
             'chapter_count', n.chapters,
             'read_through', coalesce(k.read_through, 0),
             'read_through_title', (select c.title from public.buddy_read_chapters c
                                     where c.buddy_read_id = b.id and c.kind = 'chapter' and c.position = k.read_through),
             'unread', u.n,
             'created_at', b.created_at, 'finished_at', b.finished_at, 'archived_at', b.archived_at)
           order by case b.status when 'active' then 0 when 'finished' then 1 else 2 end, b.created_at, b.id)
      from public.buddy_reads b
      left join public.buddy_read_marks k on k.buddy_read_id = b.id and k.member_id = v_uid
      cross join lateral (select count(*)::integer as chapters
                            from public.buddy_read_chapters c
                           where c.buddy_read_id = b.id and c.kind = 'chapter') n
      cross join lateral (
        select count(*)::integer as n
          from public.buddy_read_chapters c
          join public.messages m on m.chapter_id = c.id
          left join public.buddy_read_cursors cur on cur.chapter_id = c.id and cur.member_id = v_uid
         where b.status <> 'archived'
           and c.buddy_read_id = b.id
           and (case when c.kind = 'chapter' then c.position <= coalesce(k.read_through, 0)
                     else n.chapters >= 1 and coalesce(k.read_through, 0) >= n.chapters end)
           and m.sender_id is distinct from v_uid
           and (m.sender_id is null or m.sender_id in (select id from seen))
           and m.created_at > coalesce(cur.last_read_at, v_joined)) u
     where b.conversation_id = p_conversation), '[]'::jsonb);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.buddy_chapter_title(p_chapter uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_conversation uuid;
  v_title text;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  select b.conversation_id, case when c.kind = 'end' then 'Das ganze Buch' else c.title end into v_conversation, v_title
    from public.buddy_read_chapters c join public.buddy_reads b on b.id = c.buddy_read_id
   where c.id = p_chapter;
  if v_conversation is null or not public.group_member_active(v_conversation, v_uid)
     or exists (select 1 from public.chat_groups g
                 where g.conversation_id = v_conversation and g.visibility = 'public') then
    raise exception 'buddy_chapter_unavailable' using errcode = 'check_violation';
  end if;
  return v_title;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.group_chapter_of(p_conversation uuid, p_chapter uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select exists (select 1 from public.buddy_read_chapters c
                   join public.buddy_reads b on b.id = c.buddy_read_id
                   join public.chat_groups g on g.conversation_id = b.conversation_id
                  where c.id = p_chapter and b.conversation_id = p_conversation
                    and g.visibility <> 'public');
$function$
;

CREATE OR REPLACE FUNCTION public.group_first_buddy_read(p_conversation uuid, p_post uuid)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  insert into public.buddy_reads (conversation_id, source_post_id, book_title, book_author, book_cover, book_isbn, created_by)
  select p_conversation, b.post_id, b.book_title, b.book_author, b.book_cover, b.book_isbn, g.created_by
    from public.feed_book_posts b
    join public.chat_groups g on g.conversation_id = p_conversation
   where b.post_id = p_post
     and g.visibility <> 'public'
  on conflict (source_post_id) do nothing;
$function$
;

CREATE OR REPLACE FUNCTION public.post_message(p_conversation uuid, p_kind text, p_body text, p_client_id uuid, p_media_kind text DEFAULT NULL::text, p_media_path text DEFAULT NULL::text, p_media_width integer DEFAULT NULL::integer, p_media_height integer DEFAULT NULL::integer, p_media_url text DEFAULT NULL::text, p_media_duration_ms integer DEFAULT NULL::integer, p_media_peaks smallint[] DEFAULT NULL::smallint[], p_reply_to uuid DEFAULT NULL::uuid, p_book jsonb DEFAULT NULL::jsonb, p_chapter uuid DEFAULT NULL::uuid, p_spoiler boolean DEFAULT false)
 RETURNS messages
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_row public.messages;
  v_status text;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_client_id is null then
    raise exception 'message_client_id_required' using errcode = 'check_violation';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('message_sender:' || v_uid::text, 0));

  select * into v_row from public.messages where sender_id = v_uid and client_id = p_client_id;
  if found then
    if v_row.conversation_id <> p_conversation or v_row.kind <> p_kind then
      raise exception 'message_client_id_reused' using errcode = 'unique_violation';
    end if;
    return v_row;
  end if;

  if not public.conversation_writable(p_conversation) then
    raise exception 'message_conversation_unavailable' using errcode = 'check_violation';
  end if;

  -- The conversation's lock, then the gate again: an admin removing her (or a member leaving) holds this lock until the
  -- change is committed (group_system_line), so a message that passed the gate while it was still running waits here and
  -- is refused, not written after the member is gone. The first look spares a stranger a place in the queue.
  perform pg_advisory_xact_lock(hashtextextended('message_conversation:' || p_conversation::text, 0));
  if not public.conversation_writable(p_conversation) then
    raise exception 'message_conversation_unavailable' using errcode = 'check_violation';
  end if;

  if p_chapter is not null then
    -- The read first, then its chapter (the order the admins take them in: no deadlock with a division or a removal).
    select b.status into v_status
      from public.buddy_reads b
     where b.id = (select c.buddy_read_id from public.buddy_read_chapters c where c.id = p_chapter)
       and b.conversation_id = p_conversation
       and not exists (select 1 from public.chat_groups g
                        where g.conversation_id = b.conversation_id and g.visibility = 'public')
       for share;
    if v_status is not null then
      perform 1 from public.buddy_read_chapters c where c.id = p_chapter for share;
      if not found then
        v_status := null;
      end if;
    end if;
    if v_status is null then
      raise exception 'message_chapter_unavailable' using errcode = 'check_violation';
    end if;
    if v_status = 'archived' then
      raise exception 'buddy_read_archived' using errcode = 'check_violation';
    end if;
    if not (p_kind = 'text'
            or (p_kind = 'media'
                and ((p_media_kind = 'image' and p_media_path is not null)
                     or (p_media_kind = 'gif' and p_media_url is not null)))
            or (p_kind = 'book' and p_book ->> 'status' = 'quote')) then
      raise exception 'message_chapter_kind' using errcode = 'check_violation';
    end if;
  elsif p_spoiler then
    raise exception 'message_spoiler_unavailable' using errcode = 'check_violation';
  end if;

  -- The message she answers has to be one of this conversation's: a quote never
  -- reaches across conversations (nor at a message that is not there at all). In a
  -- group also one she may read: not before her window, not by a member across a block,
  -- and inside the same place: a chapter's reply answers a comment of that chapter, the chat's one a message of the chat.
  if p_reply_to is not null
     and not (case when exists (select 1 from public.conversations c where c.id = p_conversation and c.kind = 'group')
                   then exists (select 1 from public.group_messages_readable(p_conversation, p_reply_to, p_one => true,
                                                                              p_chapter => p_chapter))
                   else exists (select 1 from public.messages m
                                 where m.id = p_reply_to and m.conversation_id = p_conversation) end) then
    raise exception 'message_reply_unavailable' using errcode = 'check_violation';
  end if;

  if (select count(*) from public.messages
       where sender_id = v_uid and created_at > now() - interval '1 minute') >= 30 then
    raise exception 'message_rate_limited' using errcode = 'check_violation';
  end if;

  insert into public.messages (conversation_id, sender_id, kind, body, client_id, created_at,
                               media_kind, media_path, media_width, media_height, media_url,
                               media_duration_ms, media_peaks, reply_to, book, chapter_id, spoiler)
  values (p_conversation, v_uid, p_kind, p_body, p_client_id,
          greatest(clock_timestamp(),
                   (select max(m.created_at) + interval '1 microsecond'
                      from public.messages m where m.conversation_id = p_conversation)),
          p_media_kind, p_media_path, p_media_width, p_media_height, p_media_url,
          p_media_duration_ms, p_media_peaks, p_reply_to, p_book, p_chapter, coalesce(p_spoiler, false))
  returning * into v_row;
  return v_row;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_group_stats()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
begin
  perform public.require_admin();
  -- Existing private groups and reads only: a deleted group takes its reads with it, and nothing keeps a count of it.
  -- Communities are counted beside them, never folded into groups.
  return jsonb_build_object(
    'groups', (select count(*)::int from public.chat_groups g where g.visibility = 'private'),
    'groups_last_30_days', (select count(*)::int from public.chat_groups g
                             where g.visibility = 'private' and g.created_at >= now() - interval '30 days'),
    'buddy_reads_started', (select count(*)::int from public.buddy_reads),
    'buddy_reads_finished', (select count(*)::int from public.buddy_reads b where b.finished_at is not null),
    'communities', (select count(*)::int from public.chat_groups g where g.visibility = 'public'),
    'communities_last_30_days', (select count(*)::int from public.chat_groups g
                                  where g.visibility = 'public' and g.created_at >= now() - interval '30 days'),
    'community_members', (select count(*)::int from public.chat_group_members m
                            join public.chat_groups g on g.conversation_id = m.conversation_id
                           where g.visibility = 'public' and m.left_at is null));
end;
$function$
;

CREATE OR REPLACE FUNCTION public.inbox()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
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
                 case when cs.hidden_at is not null
                           and coalesce(v.last_message_at, '-infinity'::timestamptz) <= cs.hidden_at then 0
                      else (select count(*)::int from public.messages u
                             where u.conversation_id = v.id and u.kind <> 'system'
                               and u.sender_id is distinct from v_uid and u.read_at is null) end as unread,
                 coalesce(cs.pinned_at is not null, false) as pinned,
                 (cs.hidden_at is not null
                  and coalesce(v.last_message_at, '-infinity'::timestamptz) <= cs.hidden_at) as hidden
            from public.conversations v
            left join public.profiles p on p.id = public.conversation_partner(v.id)
            left join public.accounts a on a.id = p.id
            left join public.conversation_states cs on cs.member_id = v_uid and cs.conversation_id = v.id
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
               'visibility', g.visibility,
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
               'muted', coalesce(me.muted_until > now(), false),
               'pinned', cs.pinned_at is not null,
               'hidden', false) as j,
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
        left join public.conversation_states cs on cs.member_id = v_uid and cs.conversation_id = g.conversation_id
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
                      where not coalesce((e ->> 'muted')::boolean, false)
                        and not coalesce((e ->> 'hidden')::boolean, false))
  );
end;
$function$
;

