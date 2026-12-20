set lock_timeout = '3s';

-- Chat list state, part 2 (docs/plans/chat-list-and-communities.md, L3/L4, M-B): inbox() and inbox_summary() read the
-- member's conversation_states. One effective hide predicate for both: a direct (1:1) conversation is effectively
-- hidden while a state row exists with hidden_at is not null and the conversation's last_message_at is not newer than
-- hidden_at; a group/community row is never hidden. While hidden, its unread count is 0 in the row and both unread
-- totals; a newer message makes it visible again with the normal unread count (receipts untouched).
--
-- Rebuilt from their latest definitions: inbox (20270507120000_group_message_reports.sql).

create or replace function public.inbox()
returns jsonb
language plpgsql
stable security definer
set search_path to 'public', 'pg_catalog'
as $function$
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
$function$;

revoke all on function public.inbox() from public, anon;
grant execute on function public.inbox() to authenticated;

comment on function public.inbox() is
  'The caller''s inbox (spec 4.4, #15) as one object: conversations [{conversation_id, member_id, name, '
  'avatar_path, updated_at, is_host, departed, last_message_at, last_kind, last_body (text: first 200 '
  'characters; system: its key; phone_share and media: null), last_media_kind (media: image | gif), last_at, last_mine, unread, '
  'pinned, hidden}] by last activity, the host''s conversations included (departed: the other member deleted her '
  'account; member_id, name, avatar_path, updated_at are null and it is read-only; a conversation across a block or '
  'with a banned member is not listed). A 1:1 row is hidden while the caller''s conversation_states.hidden_at is not '
  'newer than the conversation''s last message (a newer message makes it visible again); a hidden row stays in the '
  'list with unread 0 and adds nothing to unread_total. Group rows carry pinned and hidden false. incoming and '
  'outgoing pending requests [{connection_id, member_id, name, avatar_path, updated_at, city, is_host, '
  'requested_at}], newest first (a decline is never revealed: outgoing keeps it, incoming drops it); unread_total.';

create or replace function public.inbox_summary()
returns table(unread_total integer, unread_conversations integer, incoming_requests integer, open_invitations integer)
language sql
stable security definer
set search_path to 'public', 'pg_catalog'
as $function$
  with visible as (
    select v.id
      from public.conversations v
     where auth.uid() in (v.member_a, v.member_b)
       and public.conversation_party(v.id)
  ), unread as (
    select m.conversation_id, count(*)::int as n
      from public.messages m
      join public.conversations v on v.id = m.conversation_id
      left join public.conversation_states cs
        on cs.member_id = auth.uid() and cs.conversation_id = v.id
     where m.conversation_id in (select id from visible)
       and not (cs.hidden_at is not null
                and coalesce(v.last_message_at, '-infinity'::timestamptz) <= cs.hidden_at)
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
$function$;

revoke all on function public.inbox_summary() from public, anon;
grant execute on function public.inbox_summary() to authenticated;

comment on function public.inbox_summary() is
  'The tab''s numbers: unread_total and unread_conversations (1:1 and groups that are not muted; an effectively '
  'hidden 1:1 adds nothing to either), incoming_requests, and open_invitations (a call''s group she is invited to and '
  'has not answered).';
