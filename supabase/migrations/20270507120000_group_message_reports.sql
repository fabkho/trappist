-- G8 · Reports of a group message and the Orga (docs/plans/groups.md, D7, „Moderation and reports“).
--
-- 1:1 stays as SPEC §9 says: the Orga never reads a chat, and a 1:1 message cannot be reported. In a group the one message
-- that is the problem goes with the report as an excerpt, so the Orga can judge it and hide it. Nothing else of the group
-- reaches her (no other message, no member list, no way in).
--
--   reports.message_id              the message reported (null once it is gone; the excerpt stays)
--   reports.item_kind               'message' joins 'post' and 'comment'
--   report_chat_message(…)          a group message she may read, not hers; the sender is the reported member; the words go
--                                   along as the excerpt; the same reasons and the same 5 per 24 h as every other report
--   admin_reports() / admin_report  say which reports are about a message (from_message, message {…})
--   messages.hidden_at / hidden_by  the Orga hid it: everybody but its author reads „Von der Orga ausgeblendet.“
--   admin_hide_message / admin_unhide_message   logged as message_hidden / message_unhidden
--   conversation_messages / conversation_message   blank a hidden message for everybody but its author
--
-- Hot tables (messages, reports): the file gives up in seconds if it cannot get its lock (AGENTS.md).
set lock_timeout = '3s';
set statement_timeout = '60s';

-- ----------------------------------------------------------------- the columns

alter table public.messages
  add column hidden_at timestamptz,
  add column hidden_by uuid references public.profiles on delete set null;

comment on column public.messages.hidden_at is
  'Set when the Orga hid a group message (admin_hide_message): the thread reads „Von der Orga ausgeblendet.“ for everybody but '
  'its author, who still sees her words with that line. Null otherwise.';
comment on column public.messages.hidden_by is 'The admin who hid it (her profile; set null when it goes).';

alter table public.reports
  add column message_id uuid references public.messages on delete set null;

alter table public.reports drop constraint reports_item_kind_known;
alter table public.reports
  add constraint reports_item_kind_known check (item_kind is null or item_kind in ('post', 'comment', 'message'));

-- A report points at one thing. A message report carries its group's conversation too (the Orga's row says which group it was);
-- both go null on their own when the group is deleted, the excerpt stays.
alter table public.reports drop constraint reports_one_target;
alter table public.reports
  add constraint reports_one_target check (
    num_nonnulls(post_id, comment_id, message_id) <= 1
    and (conversation_id is null or (post_id is null and comment_id is null)));

comment on column public.reports.message_id is 'The group message reported (null once it is gone; the excerpt stays).';
comment on column public.reports.item_kind is 'post | comment | message: what a content report was about, also once it is gone.';

-- ----------------------------------------------------------------- the Protokoll

do $$
declare
  v_list text;
begin
  select substring(pg_get_constraintdef(c.oid) from 'ARRAY\[(.*)\]')
    into v_list
    from pg_constraint c
   where c.conrelid = 'public.admin_log'::regclass and c.conname = 'admin_log_action_known';
  if v_list is null then
    raise exception 'admin_log_action_known not found';
  end if;
  alter table public.admin_log drop constraint admin_log_action_known;
  execute format(
    'alter table public.admin_log add constraint admin_log_action_known check (action in (%s, %L, %L))',
    regexp_replace(v_list, '::text', '', 'g'), 'message_hidden', 'message_unhidden');
end;
$$;

-- ------------------------------------------------------------ what a message says

-- The words of a group message as an excerpt: its text; „Foto“ / „GIF“ / „Sprachnachricht“ (and the caption); a book card as
-- feed_book_text words it. Internal.
create or replace function public.message_excerpt(m public.messages)
returns text
language sql
immutable
set search_path = public, pg_catalog
as $$
  select left(case m.kind
           when 'media' then concat_ws(E'\n',
             case m.media_kind when 'image' then 'Foto' when 'gif' then 'GIF' when 'voice' then 'Sprachnachricht' end,
             nullif(m.body, ''))
           when 'book' then concat_ws(E'\n',
             (m.book ->> 'title') || coalesce(' – ' || (m.book ->> 'author'), '') || ' (' || (m.book ->> 'status') || ')',
             case when m.book ->> 'quote' is not null
                  then '„' || (m.book ->> 'quote') || '“' || coalesce(', S. ' || (m.book ->> 'quote_page'), '') end,
             case when m.book ->> 'rating' is not null or m.book ->> 'verdict' is not null
                  then concat_ws(' ', repeat('★', coalesce((m.book ->> 'rating')::int, 0)), m.book ->> 'verdict') end,
             nullif(m.body, ''))
           else m.body
         end, 2000);
$$;

revoke all on function public.message_excerpt(public.messages) from public, anon, authenticated;

-- A message as a reader gets it: a hidden one is blank for everybody but its author, who reads her words. Internal.
create or replace function public.message_as_read(m public.messages)
returns public.messages
language plpgsql
stable
set search_path = public, pg_catalog
as $$
begin
  if m.hidden_at is not null and m.sender_id is distinct from auth.uid() then
    m.kind := 'text';
    m.body := '';
    m.media_kind := null;
    m.media_path := null;
    m.media_url := null;
    m.media_width := null;
    m.media_height := null;
    m.media_duration_ms := null;
    m.media_peaks := null;
    m.book := null;
    m.reply_to := null;
  end if;
  return m;
end;
$$;

revoke all on function public.message_as_read(public.messages) from public, anon, authenticated;

-- As in 20270502120000_chat_groups.sql; a group's hidden message is blank for everybody but its author (hidden_at tells why).
create or replace function public.conversation_messages(
  p_conversation uuid, p_before timestamptz default null, p_limit integer default 50, p_after timestamptz default null)
returns setof public.messages
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 200);
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  if exists (select 1 from public.conversations c where c.id = p_conversation and c.kind = 'group') then
    if not public.group_member_active(p_conversation, auth.uid()) then
      raise exception 'message_conversation_unavailable' using errcode = 'check_violation';
    end if;
    return query
      select (public.message_as_read(g)).*
        from public.group_messages_readable(p_conversation, null, p_before, p_after, v_limit) g;
    return;
  end if;

  if not public.conversation_party(p_conversation) then
    raise exception 'message_conversation_unavailable' using errcode = 'check_violation';
  end if;

  return query
    select * from public.messages m
     where m.conversation_id = p_conversation
       and (p_before is null or m.created_at < p_before)
       and (p_after is null or m.created_at > p_after)
     order by m.created_at desc, m.id desc
     limit v_limit;
end;
$$;

create or replace function public.conversation_message(p_id uuid)
returns setof public.messages
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_conversation uuid;
  v_kind text;
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_id is null then
    return;
  end if;

  select m.conversation_id, c.kind into v_conversation, v_kind
    from public.messages m
    join public.conversations c on c.id = m.conversation_id
   where m.id = p_id;
  if v_conversation is null then
    return;
  end if;

  if v_kind = 'group' then
    return query select (public.message_as_read(g)).*
                   from public.group_messages_readable(v_conversation, p_id, p_one => true) g;
  else
    return query select m.* from public.messages m
                  where m.id = p_id and public.conversation_party(m.conversation_id);
  end if;
end;
$$;

-- ------------------------------------------------------------------- the report

-- A group message she may read, not her own: the reported member is its sender, the words go along as the excerpt. Same
-- reasons, the same 5 per 24 h as report_member. A 1:1 message, a system line, a hidden message, one of a member who has
-- gone and one she cannot read are all „unavailable“.
create or replace function public.report_chat_message(p_message uuid, p_reason text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_note text := nullif(btrim(coalesce(p_note, ''), E' \t\n\r'), '');
  v_conversation uuid;
  v_msg public.messages;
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

  select m.conversation_id into v_conversation
    from public.messages m
    join public.conversations c on c.id = m.conversation_id and c.kind = 'group'
   where m.id = p_message;
  if v_conversation is not null then
    select g.* into v_msg from public.group_messages_readable(v_conversation, p_message, p_one => true) g;
  end if;
  if v_msg.id is null or v_msg.kind = 'system' or v_msg.sender_id is null or v_msg.hidden_at is not null then
    raise exception 'report_message_unavailable' using errcode = 'check_violation';
  end if;
  if v_msg.sender_id = v_uid then
    raise exception 'report_self' using errcode = 'check_violation';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('report_reporter:' || v_uid::text, 0));
  if (select count(*) from public.reports
       where reporter_id = v_uid and created_at > now() - interval '24 hours') >= 5 then
    raise exception 'report_rate_limited' using errcode = 'check_violation';
  end if;

  insert into public.reports (reporter_id, reported_id, reason, note, conversation_id, message_id, excerpt, item_kind)
  values (v_uid, v_msg.sender_id, p_reason, v_note, v_conversation, v_msg.id,
          nullif(public.message_excerpt(v_msg), ''), 'message');
end;
$$;

comment on function public.report_chat_message(uuid, text, text) is
  'The caller reports message p_message of a group she may read, not her own: the reported member is its sender, the words '
  '(or „Foto“ / „GIF“ / „Sprachnachricht“, a book card as the Feed words it) go along as the excerpt, with the group''s '
  'conversation. Same reasons and limit (5 per 24 h, shared with every report) as report_member; she cannot read it back. '
  'Only group messages: a 1:1 message is unavailable. Raises report_message_unavailable, report_self, report_reason_invalid, '
  'report_note_too_long, report_rate_limited, not_signed_in.';

revoke all on function public.report_chat_message(uuid, text, text) from public, anon;
grant execute on function public.report_chat_message(uuid, text, text) to authenticated;

-- ----------------------------------------------------------- the inbox's last line

-- As in 20270504120000_message_book.sql; a group's last line, when the Orga hid that message, is blank for everybody but its
-- author (message_as_read) and says last_hidden: the app words it „Von der Orga ausgeblendet.“, as the thread does (not the
-- message before it: the thread shows the line in its place too). inbox_summary() counts only, so it needs nothing.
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

  return jsonb_build_object(
    'conversations', v_conversations,
    'incoming', v_incoming,
    'outgoing', v_outgoing,
    -- A call's open invitations (G6): rows beside the requests, here.
    'invitations', '[]'::jsonb,
    'unread_total', (select coalesce(sum((e ->> 'unread')::int), 0)
                       from jsonb_array_elements(v_conversations) e
                      where not coalesce((e ->> 'muted')::boolean, false))
  );
end;
$$;

-- ------------------------------------------------------------------- the push

-- A message hidden before its push is sent does not push: the event knows its message.
alter table public.push_events
  add column message_id uuid references public.messages on delete set null;
comment on column public.push_events.message_id is
  'The message a group_message event is about (null for the other kinds): admin_hide_message withdraws the unsent ones.';
create index push_events_message_idx on public.push_events (message_id) where message_id is not null;

drop function public.push_enqueue_many(uuid[], text, uuid, uuid, text, uuid);
create function public.push_enqueue_many(
  p_recipients uuid[], p_kind text, p_actor uuid, p_conversation uuid, p_media text default null,
  p_post uuid default null, p_message uuid default null)
returns integer
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_n integer;
begin
  insert into public.push_events (recipient, kind, actor, conversation_id, media, post_id, message_id)
  select r, p_kind, p_actor, p_conversation, p_media, p_post, p_message
    from unnest(p_recipients) as t(r)
   where public.push_wanted(r, p_actor, p_kind, p_post, p_conversation);
  get diagnostics v_n = row_count;
  return v_n;
exception when others then
  raise warning 'push: % for % recipients not queued: %', p_kind, cardinality(p_recipients), sqlerrm;
  return 0;
end;
$$;

comment on function public.push_enqueue_many(uuid[], text, uuid, uuid, text, uuid, uuid) is
  'push_enqueue for many recipients in one insert (and so one call to the Edge Function); p_message is the message a '
  'group_message is about. Internal; never raises.';

revoke all on function public.push_enqueue_many(uuid[], text, uuid, uuid, text, uuid, uuid) from public, anon, authenticated;

-- As in 20270506120000_chat_groups_push.sql; the event carries its message.
create or replace function public.messages_push()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v public.conversations;
  v_media text := case when new.kind = 'media' then new.media_kind
                       when new.kind = 'book' then 'book_' || (new.book ->> 'status') end;
begin
  if new.sender_id is null or new.kind = 'system' then
    return null;
  end if;
  begin
    select * into v from public.conversations where id = new.conversation_id;
    if v.kind = 'group' then
      perform public.push_enqueue_many(
        array(select m.member_id from public.chat_group_members m
               where m.conversation_id = new.conversation_id and m.left_at is null and m.member_id <> new.sender_id),
        'group_message', new.sender_id, new.conversation_id, v_media, null, new.id);
      return null;
    end if;
    perform public.push_enqueue(
      case when v.member_a = new.sender_id then v.member_b
           when v.member_b = new.sender_id then v.member_a end,
      'message', new.sender_id, new.conversation_id, v_media);
  exception when others then
    raise warning 'push: message % not queued: %', new.id, sqlerrm;
  end;
  return null;
end;
$$;

-- ------------------------------------------------------------------- live

-- message.hidden {conversation_id, message_id, sender_id, hidden} to the members who may read that message (the people of
-- group_recipients: active, in the group by then, no block with its sender), the author included. Carries no words: a hide
-- is blanked in the app, a show is read again with conversation_message. Internal.
create or replace function public.message_hidden_changed(p_message public.messages)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_member uuid;
begin
  for v_member in
    select r from public.group_recipients(p_message.conversation_id, array[p_message.sender_id], p_message.created_at) r
  loop
    perform realtime.send(
      jsonb_build_object('conversation_id', p_message.conversation_id, 'message_id', p_message.id,
                         'sender_id', p_message.sender_id, 'hidden', p_message.hidden_at is not null),
      'message.hidden', public.member_topic(v_member), true);
  end loop;
end;
$$;

revoke all on function public.message_hidden_changed(public.messages) from public, anon, authenticated;

-- ------------------------------------------------------------------- the Orga

-- As in 20270326120000_feed_comments_push.sql, plus from_message.
drop function public.admin_reports(boolean);
create function public.admin_reports(p_include_resolved boolean default false)
returns table (
  id                   uuid,
  reason               text,
  note                 text,
  created_at           timestamptz,
  resolved_at          timestamptz,
  conversation_id      uuid,
  reporter_id          uuid,
  reporter_name        text,
  reported_id          uuid,
  reported_name        text,
  from_chat            boolean,
  resolved_by          uuid,
  resolved_by_name     text,
  reporter_avatar_path text,
  reporter_updated_at  timestamptz,
  reported_avatar_path text,
  reported_updated_at  timestamptz,
  reported_banned      boolean,
  from_post            boolean,
  from_comment         boolean,
  from_message         boolean
)
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
begin
  perform public.require_admin();
  return query
    select r.id, r.reason, r.note, r.created_at, r.resolved_at, r.conversation_id,
           r.reporter_id, rp.name, r.reported_id, dp.name,
           r.conversation_id is not null, r.resolved_by, public.account_label(r.resolved_by),
           rp.avatar_path, rp.updated_at, dp.avatar_path, dp.updated_at, public.is_banned(r.reported_id),
           coalesce(r.item_kind = 'post', false),
           coalesce(r.item_kind = 'comment', false),
           coalesce(r.item_kind = 'message', false)
      from public.reports r
      left join public.profiles rp on rp.id = r.reporter_id
      join public.profiles dp on dp.id = r.reported_id
     where p_include_resolved or r.resolved_at is null
     order by r.created_at desc, r.id;
end;
$$;

comment on function public.admin_reports(boolean) is
  'The organizer''s report queue: open reports newest first (resolved ones too with p_include_resolved), '
  'with both members'' names and photos, from_chat, from_post (a Feed post), from_comment (a Feed comment), from_message '
  '(one group message), who resolved it, whether the reported member is banned. reporter_* are null once the reporter has '
  'deleted her account. Never a chat. Raises admin_only.';

revoke all on function public.admin_reports(boolean) from public, anon;
grant execute on function public.admin_reports(boolean) to authenticated;

-- As in 20270420120000_feed_book_posts.sql, plus the group message.
create or replace function public.admin_report(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_result jsonb;
begin
  perform public.require_admin();
  select jsonb_build_object(
           'id', r.id, 'reason', r.reason, 'note', r.note, 'created_at', r.created_at,
           -- Whether it came from a chat: never the chat. Admins cannot read it.
           'from_chat', r.conversation_id is not null,
           'from_post', coalesce(r.item_kind = 'post', false),
           'from_comment', coalesce(r.item_kind = 'comment', false),
           'from_message', coalesce(r.item_kind = 'message', false),
           'post', case when r.item_kind = 'post'
                        then jsonb_build_object(
                               'id', r.post_id,
                               'excerpt', r.excerpt,
                               'body', coalesce(public.feed_book_text(r.post_id, fp.body), fp.body, public.feed_poll_text(r.post_id)),
                               'visibility', fp.visibility,
                               'created_at', fp.created_at,
                               'edited_at', fp.edited_at,
                               'hidden', fp.hidden_at is not null,
                               'pinned', fp.pinned_at is not null,
                               'deleted', r.post_id is null,
                               'images', coalesce((select jsonb_agg(jsonb_build_object(
                                                                      'path', i.path, 'width', i.width,
                                                                      'height', i.height, 'kind', i.media_kind)
                                                                    order by i.position)
                                                     from public.feed_post_images i
                                                    where i.post_id = r.post_id), '[]'::jsonb))
                   end,
           'comment', case when r.item_kind = 'comment'
                           then jsonb_build_object(
                                  'id', r.comment_id,
                                  'post_id', fc.post_id,
                                  'excerpt', r.excerpt,
                                  'body', fc.body,
                                  'media_url', fc.media_url,
                                  'created_at', fc.created_at,
                                  'edited_at', fc.edited_at,
                                  'hidden', fc.hidden_at is not null,
                                  'deleted', r.comment_id is null or fc.deleted_at is not null)
                      end,
           -- A group message: the words as they were when she reported it, never the group, its members or other messages.
           'message', case when r.item_kind = 'message'
                           then jsonb_build_object(
                                  'id', r.message_id,
                                  'excerpt', r.excerpt,
                                  'group_name', g.title,
                                  'created_at', gm.created_at,
                                  'hidden', gm.hidden_at is not null,
                                  'deleted', r.message_id is null)
                      end,
           'resolved_at', r.resolved_at, 'resolved_by', r.resolved_by,
           'resolved_by_name', public.account_label(r.resolved_by),
           'reporter', case when rp.id is null then null
                            else jsonb_build_object('id', rp.id, 'name', rp.name, 'avatar_path', rp.avatar_path,
                                                    'updated_at', rp.updated_at) end,
           'reported', jsonb_build_object('id', dp.id, 'name', dp.name, 'avatar_path', dp.avatar_path,
                                          'updated_at', dp.updated_at, 'banned', public.is_banned(dp.id),
                                          'reports', (select count(*)::int from public.reports x
                                                       where x.reported_id = dp.id)))
    into v_result
    from public.reports r
    left join public.profiles rp on rp.id = r.reporter_id
    join public.profiles dp on dp.id = r.reported_id
    left join public.feed_posts fp on fp.id = r.post_id
    left join public.feed_comments fc on fc.id = r.comment_id
    left join public.messages gm on gm.id = r.message_id
    left join public.chat_groups g on g.conversation_id = r.conversation_id
   where r.id = p_id;

  if v_result is null then
    raise exception 'admin_report_unavailable' using errcode = 'no_data_found';
  end if;
  return v_result;
end;
$$;

comment on function public.admin_report(uuid) is
  'One report: reason, note, created_at, from_chat (never the chat itself), from_post and post {id, excerpt (the '
  'text when she reported it), body (now; a poll: the question and the options; a book post: the book, passage, verdict and words; null once deleted), visibility, created_at, edited_at, hidden, pinned, '
  'deleted, images [{path, width, height, kind}] (read through signed URLs while the report is open)}, '
  'from_comment and comment {id, post_id, excerpt, body (null once deleted), media_url (her GIF at KLIPY), '
  'created_at, edited_at, hidden, deleted} (a report about a friends-only post or a comment under one reaches the '
  'Orga only like this), resolved_at, resolved_by (+ name), reporter {id, name, avatar_path, updated_at} or null (she '
  'deleted her account), reported {id, name, avatar_path, updated_at, banned, reports}. Raises '
  'admin_report_unavailable, admin_only. from_message and message {id, excerpt (the words when she reported it), '
  'group_name, created_at, hidden, deleted}: a report about one group message reaches the Orga only like this (D7), '
  'nothing else of the group.';


-- The Orga hides one group message: everybody but its author reads „Von der Orga ausgeblendet.“. Idempotent. Logged. She
-- never opens the group: she gets here from a report, with the message's id.
create or replace function public.admin_hide_message(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := public.require_admin();
  v_row public.messages;
  v_group text;
begin
  select m.* into v_row from public.messages m where m.id = p_id for update;
  if not found then
    raise exception 'admin_message_unavailable' using errcode = 'no_data_found';
  end if;
  select g.title into v_group from public.chat_groups g where g.conversation_id = v_row.conversation_id;
  if v_group is null or v_row.kind = 'system' then
    raise exception 'admin_message_unavailable' using errcode = 'no_data_found';
  end if;
  if v_row.hidden_at is not null then
    return;
  end if;
  update public.messages set hidden_at = now(), hidden_by = v_uid where id = p_id returning * into v_row;
  -- A push still waiting for its delivery is withdrawn (the Edge Function sends nothing for an event with an error).
  update public.push_events set error = 'message_hidden' where message_id = p_id and sent_at is null and error is null;
  perform public.message_hidden_changed(v_row);
  perform public.admin_log_write('message_hidden', p_id, coalesce(public.account_label(v_row.sender_id), '?'),
    jsonb_build_object('group', v_group));
end;
$$;

comment on function public.admin_hide_message(uuid) is
  'The Orga hides a group message (everybody but its author reads „Von der Orga ausgeblendet.“, in the thread and in the '
  'inbox; its unsent push is withdrawn; members with the chat open are told: message.hidden). Idempotent. Logged. '
  'Raises admin_only, admin_message_unavailable (not a group message).';

revoke all on function public.admin_hide_message(uuid) from public, anon;
grant execute on function public.admin_hide_message(uuid) to authenticated;

create or replace function public.admin_unhide_message(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_row public.messages;
  v_group text;
begin
  perform public.require_admin();
  select m.* into v_row from public.messages m where m.id = p_id for update;
  if not found then
    raise exception 'admin_message_unavailable' using errcode = 'no_data_found';
  end if;
  select g.title into v_group from public.chat_groups g where g.conversation_id = v_row.conversation_id;
  if v_group is null then
    raise exception 'admin_message_unavailable' using errcode = 'no_data_found';
  end if;
  if v_row.hidden_at is null then
    return;
  end if;
  update public.messages set hidden_at = null, hidden_by = null where id = p_id returning * into v_row;
  perform public.message_hidden_changed(v_row);
  perform public.admin_log_write('message_unhidden', p_id, coalesce(public.account_label(v_row.sender_id), '?'),
    jsonb_build_object('group', v_group));
end;
$$;

comment on function public.admin_unhide_message(uuid) is
  'The Orga shows a hidden group message again. Idempotent. Logged. Raises admin_only, admin_message_unavailable.';

revoke all on function public.admin_unhide_message(uuid) from public, anon;
grant execute on function public.admin_unhide_message(uuid) to authenticated;
