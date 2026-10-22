-- Group chats, the core in the database (docs/plans/groups.md, package G1; owner's decisions D0–D14).
--
-- A group is a third kind of conversation: `conversations.kind = 'group'` with a membership table. Everything the
-- 1:1 chat has (messages, photos, GIFs, voice, replies, reactions, the private bucket, the sweep) is reused; the
-- 1:1 rules do not move. Every 1:1 path asks `auth.uid() in (member_a, member_b)` and a group has neither, so a
-- group is invisible to all of them until a group branch is written on purpose. The one 1:1 helper that would
-- misread a group is conversation_departed() (a null member reads as „departed“), which gets a kind check.
--
--   chat_groups, chat_group_members   the group and who is in it (a row per member and group, kept after she
--                                     leaves: `left_at`, `left_reason`; coming back is an update with a new
--                                     `joined_at`). No grant: read and written by the functions below.
--   group_member_active(conv, who)    an active member whose profile is complete and who is not banned. Internal.
--   conversation_writable(conv)       1:1: the partner rule as it was (conversation_partner is not null); a group:
--                                     the caller is an active member. The one write gate of post_message().
--   group_messages_readable(conv, …)  the set-based read of a group: none unless the caller is an active member;
--                                     then the messages from her `joined_at` on when history is 'since_join', all
--                                     when 'all', without those of a member she may not see (a block either way,
--                                     banned, hidden) and without system lines about one. Takes one message, a page's
--                                     bounds and a limit as well, so a page, the reply fetch, a reaction's check
--                                     and the bucket's check are one rule. Internal; every group read asks it (the
--                                     Feed's feed_comments_readable pattern, #268), the table policies give a
--                                     group's rows no direct read.
--   create_group, add_group_members, remove_group_member, leave_group, rename_group, set_group_admin, group_info
--   conversation_messages / conversation_message / conversation_reactions   one entry for both kinds
--   mark_read                         a group: a cursor per member (`last_read_at`), never `messages.read_at`
--   reactions                         written by the member under RLS as in 1:1 (message_reaction_allowed knows the
--                                     group), read through conversation_reactions; the table gives a member only
--                                     her own reaction directly (an upsert has to read its row)
--   chat-media                        chat_media_readable / chat_media_writable know a group's paths
--
-- Who runs a group (D5): two roles, `admin` and `member`, and as many admins as the group likes. An admin makes any
-- member admin and takes it back, also from another admin and from herself, as long as one admin stays
-- (`group_last_admin`). When the last admin leaves, the longest member becomes admin, so a group always has one;
-- when nobody is left, the group is deleted. Adds are direct and only from the admin's own connections (D3), the
-- group is capped at 30 members (D4, checked under an advisory lock per group), no phone number goes into a group
-- (D14), a block inside a group follows the Feed's rule (D6): nobody is removed and nothing is said, the two stop
-- seeing each other inside it.
--
-- NOT here (each its own package): inbox() and inbox_summary() (G2), the live fan-out to the members' topics
-- (G2; until then messages_broadcast_new and message_reactions_broadcast skip a group explicitly), account
-- deletion, the ban's stand-in admin and the export (G2), push (G5; messages_push skips a group explicitly: a
-- group's null members would reach push_enqueue as a null recipient), a call's group (G6), the book card (G7),
-- reports (G8), the picture (G9), buddy reads (G11).
--
-- Every refusal is an exception whose message is a key, turned into German by web/app/data/chat.ts:
--   group_unavailable          no such group, or she is not (any more) an active member: the same answer
--   group_not_admin            an active member who is not an admin
--   group_not_allowed          her profile is incomplete or she is banned
--   group_member_hidden        a hidden admin starts or adds nothing
--   group_title_invalid        a name of 1–60 characters
--   group_members_too_few      create: at least two others (D13); add: at least one
--   group_too_many             create: at most 29 others besides her (D4)
--   group_not_connected        a member who is not an accepted connection she may see both ways
--   group_full                 30 active members (D4)
--   group_rate_limited         10 groups and 60 added members (those a group starts with count) per 24 hours
--   group_member_unavailable   the member is not an active member of this group
--   group_remove_self          an admin does not remove herself: she leaves
--   group_last_admin           a group keeps one admin
--   group_client_id_required
--   message_phone_group        „Nummer teilen“ stays 1:1 (D14)
-- Sending, reading and reacting into a group she is not in keep the chat's own key, message_conversation_unavailable.

-- A DDL that cannot get its lock fails fast instead of queueing every member's request behind it (repo AGENTS.md):
-- `conversations` and `messages` are hot tables.
set lock_timeout = '3s';
set statement_timeout = '60s';

-- ------------------------------------------------------- conversations: a third kind

alter table public.conversations
  drop constraint conversations_kind_known,
  add constraint conversations_kind_known check (kind in ('connection', 'host', 'group')),
  add constraint conversations_group_shape check (
    kind <> 'group' or (member_a is null and member_b is null and connection_id is null));

-- A group names no two members: its null members are no departure. As in 20261215120000_host_and_ban.sql, with the
-- kind check the plan asks for (conversation_departed(v) → v.kind <> 'group' and …).
create or replace function public.conversation_departed(v public.conversations)
returns boolean
language sql
immutable
set search_path = public, pg_catalog
as $$
  select v.kind <> 'group'
     and (v.member_a is null or v.member_b is null or (v.kind = 'connection' and v.connection_id is null));
$$;

-- ----------------------------------------------------------------- the tables

create table public.chat_groups (
  conversation_id uuid primary key references public.conversations on delete cascade,
  title           text not null,
  photo_path      text,
  history         text not null,
  created_by      uuid references public.profiles on delete set null,
  source_post_id  uuid unique references public.feed_book_posts (post_id) on delete set null,
  book            jsonb,
  entry_closed    boolean not null default false,
  client_id       uuid,
  created_at      timestamptz not null default now(),
  constraint chat_groups_title_len check (char_length(title) between 1 and 60),
  constraint chat_groups_history check (history in ('all', 'since_join')),
  constraint chat_groups_client_once unique (created_by, client_id),
  -- The call's book as a snapshot, the shape and limits of feed_book_posts: the group keeps its cover and title when
  -- the call is deleted.
  constraint chat_groups_book check (
    book is null
    or (jsonb_typeof(book) = 'object'
        and (book - 'title' - 'author' - 'cover' - 'isbn') = '{}'::jsonb
        and char_length(book ->> 'title') between 1 and 200
        and (book ->> 'author' is null or char_length(book ->> 'author') between 1 and 200)
        and (book ->> 'cover' is null or book ->> 'cover' ~ '^books/[0-9a-f]{32}\.(jpg|png|webp)$')
        and (book ->> 'isbn' is null or book ->> 'isbn' ~ '^([0-9]{13}|[0-9]{9}[0-9Xx])$')))
);

comment on table public.chat_groups is
  'A group chat: the conversation of kind group (conversations.kind), its name (1–60, trimmed by the functions), '
  'the picture path (G9), how much history a later joiner reads (history: all for a call''s group, since_join for '
  'one made by hand, D2), who made it, the call it came from (source_post_id, null after the post is deleted), '
  'the call''s book as a snapshot, whether a call''s group takes nobody new (entry_closed, D17) and the client id '
  'that makes create_group idempotent. No grant: read and written by security-definer functions.';

create table public.chat_group_members (
  conversation_id uuid not null references public.chat_groups on delete cascade,
  member_id       uuid not null references public.profiles on delete cascade,
  role            text not null default 'member',
  added_by        uuid references public.profiles on delete set null,
  joined_at       timestamptz not null default clock_timestamp(),
  left_at         timestamptz,
  left_reason     text,
  last_read_at    timestamptz,
  muted_until     timestamptz,
  primary key (conversation_id, member_id),
  constraint chat_group_members_role check (role in ('admin', 'member')),
  constraint chat_group_members_left_reason check (left_reason in ('left', 'removed')),
  constraint chat_group_members_left check ((left_at is null) = (left_reason is null))
);

comment on table public.chat_group_members is
  'A row per member and group, kept after she leaves: left_at and left_reason (left or removed; an admin may add '
  'a removed member back, and coming back is an update with a new joined_at). role is admin or member, as many '
  'admins as the group likes. added_by is null for a member who came in herself (a call''s group). last_read_at is '
  'her unread cursor (a group has no read receipts), muted_until her mute (G5; infinity = always). No grant.';

-- Her groups, the cascade from her profile, the rate limit's count of her additions.
create index chat_group_members_active_idx on public.chat_group_members (member_id) where left_at is null;
create index chat_group_members_member_idx on public.chat_group_members (member_id);
create index chat_group_members_added_by_idx on public.chat_group_members (added_by);

-- What a member has made and added in the last 24 hours, kept apart from the groups: deleting a group (the last member
-- leaving) must not give her the day's allowance back. create_group writes a 'group' row and an 'add' row per member
-- it puts in, add_group_members an 'add' row; the two functions delete her rows older than a day under her lock.
create table public.chat_group_rate_log (
  id         bigint generated always as identity primary key,
  actor_id   uuid not null references public.profiles on delete cascade,
  kind       text not null,
  n          integer not null,
  created_at timestamptz not null default now(),
  constraint chat_group_rate_log_kind check (kind in ('group', 'add')),
  constraint chat_group_rate_log_n check (n >= 1)
);

comment on table public.chat_group_rate_log is
  'The daily limits of groups: a row per group made (kind group, n 1) and per members added (kind add, n = how many), '
  'by whom and when. Lives on when the group is deleted; the functions drop a member''s rows older than 24 hours. '
  'No grant.';

create index chat_group_rate_log_actor_idx on public.chat_group_rate_log (actor_id, created_at);

alter table public.chat_groups enable row level security;
alter table public.chat_group_members enable row level security;
alter table public.chat_group_rate_log enable row level security;
revoke all on public.chat_groups, public.chat_group_members, public.chat_group_rate_log from anon, authenticated;

-- ------------------------------------------------ messages: system lines name people

alter table public.messages
  add column actor_id   uuid references public.profiles on delete set null,
  add column subject_id uuid references public.profiles on delete set null;

comment on column public.messages.actor_id is
  'System lines only: who did it („Mira hat Lena hinzugefügt.“: Mira). Set null with her account: the app words it „Gelöschtes Mitglied“.';
comment on column public.messages.subject_id is
  'System lines only: to whom („Mira hat Lena hinzugefügt.“: Lena).';

create index messages_actor_idx on public.messages (actor_id) where actor_id is not null;
create index messages_subject_idx on public.messages (subject_id) where subject_id is not null;

-- The system lines of a group, besides the 1:1 'connected' and 'host_opened':
--   group_created            actor made the group (by hand)
--   call_group_created       actor, the call's author, opened the group for her call (G6)
--   group_added              actor added subject
--   group_joined             subject came in from the call (G6)
--   group_left               actor left
--   group_removed            actor removed subject
--   group_renamed            actor renamed the group
--   group_photo              actor changed the picture (G9)
--   group_admin              subject is admin now (actor made her one, or she was the longest member when the last admin left)
--   group_admin_removed      subject is no admin any more
--   call_gone                the call in the Feed was deleted (G6)
--   call_chat_closed         actor closed the group for new readers of the call (G6)
--   call_chat_opened         actor opened it again (G6)
alter table public.messages
  drop constraint messages_system_key,
  add constraint messages_system_key check (
    kind <> 'system'
    or (body in ('connected', 'host_opened',
                 'group_created', 'call_group_created', 'group_added', 'group_joined', 'group_left', 'group_removed',
                 'group_renamed', 'group_photo', 'group_admin', 'group_admin_removed',
                 'call_gone', 'call_chat_closed', 'call_chat_opened')
        and sender_id is null)),
  add constraint messages_system_people check (kind = 'system' or (actor_id is null and subject_id is null));

-- --------------------------------------------------------------------- who is in

-- An active member: a row that has not been left, whose profile is complete and who is not banned. The one place
-- membership is decided; every group rule asks it. Internal.
create or replace function public.group_member_active(p_conversation uuid, p_member uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select exists (select 1 from public.chat_group_members m
                  where m.conversation_id = p_conversation
                    and m.member_id = p_member
                    and m.left_at is null
                    and public.profile_is_complete(m.member_id)
                    and not public.is_banned(m.member_id));
$$;

comment on function public.group_member_active(uuid, uuid) is
  'Whether p_member is an active member of group p_conversation: her row has not been left, her profile is complete, '
  'she is not banned (unban brings her back, her row stays). Internal.';

revoke all on function public.group_member_active(uuid, uuid) from public, anon, authenticated;

-- The role of an active member, or null (no such group, not hers, left, banned). Internal.
create or replace function public.group_active_role(p_conversation uuid, p_member uuid)
returns text
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select m.role from public.chat_group_members m
   where m.conversation_id = p_conversation
     and m.member_id = p_member
     and public.group_member_active(m.conversation_id, m.member_id);
$$;

revoke all on function public.group_active_role(uuid, uuid) from public, anon, authenticated;

-- The people of a group (every row, left ones included: their messages stay) whom the caller may see: member_visible's
-- rule as the Feed has it for a commenter or a joiner, so no block either way, not banned, complete, and not a hidden
-- admin (unless it is her): a member who hid her profile after she was in is gone for the others, her words and her
-- row in the list with her. Internal; the block filter of every group read, computed once per call over at most a few
-- dozen people instead of once per message.
create or replace function public.group_visible_members(p_conversation uuid)
returns setof uuid
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select m.member_id from public.chat_group_members m
   where m.conversation_id = p_conversation
     and public.visible_between(auth.uid(), m.member_id)
     and (m.member_id = auth.uid() or not public.profile_hidden(m.member_id));
$$;

revoke all on function public.group_visible_members(uuid) from public, anon, authenticated;

-- ------------------------------------------------------------------- write gate

create or replace function public.conversation_writable(p_conversation uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select coalesce((select case when c.kind = 'group'
                               then public.group_member_active(c.id, auth.uid())
                               else public.conversation_partner(c.id) is not null end
                     from public.conversations c
                    where c.id = p_conversation), false);
$$;

comment on function public.conversation_writable(uuid) is
  'Whether the caller may write into conversation p_conversation: 1:1, as before, conversation_partner is not null '
  '(a party, connected or the host''s, nobody departed, visible both ways); a group, she is an active member. The one '
  'gate of post_message().';

revoke all on function public.conversation_writable(uuid) from public, anon;
grant execute on function public.conversation_writable(uuid) to authenticated;

-- ------------------------------------------------------------------- group reads

-- The messages of group p_conversation that the caller may read, newest first. None unless she is an active member;
-- then the messages created at or after her joined_at when the group's history is 'since_join' (all of them when it is
-- 'all'), without the messages of a member she may not see (group_visible_members: a block either way, banned), and
-- without a system line whose actor or subject she may not see. p_message (one message), p_before / p_after (the
-- page's bounds on created_at) and p_limit narrow it inside, so a page is an index scan that stops early.
-- p_one says p_message is wanted: with it a null p_message finds nothing, so a lookup that failed can never widen to
-- the whole window; without it p_message is ignored. Internal.
create or replace function public.group_messages_readable(
  p_conversation uuid, p_message uuid default null,
  p_before timestamptz default null, p_after timestamptz default null,
  p_limit integer default null, p_one boolean default false)
returns setof public.messages
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  with me as materialized (
    select m.joined_at, g.history
      from public.chat_group_members m
      join public.chat_groups g on g.conversation_id = m.conversation_id
     where m.conversation_id = p_conversation
       and m.member_id = auth.uid()
       and public.group_member_active(m.conversation_id, m.member_id)
  ),
  seen as materialized (
    select v as id from public.group_visible_members(p_conversation) v
  )
  select msg.*
    from public.messages msg
    join me on true
   where msg.conversation_id = p_conversation
     and (not p_one or msg.id = p_message)
     and (p_before is null or msg.created_at < p_before)
     and (p_after is null or msg.created_at > p_after)
     and (me.history = 'all' or msg.created_at >= me.joined_at)
     and (msg.sender_id is null or msg.sender_id in (select id from seen))
     and (msg.kind <> 'system'
          or ((msg.actor_id is null or msg.actor_id in (select id from seen))
              and (msg.subject_id is null or msg.subject_id in (select id from seen))))
   order by msg.created_at desc, msg.id desc
   limit p_limit;
$$;

comment on function public.group_messages_readable(uuid, uuid, timestamptz, timestamptz, integer, boolean) is
  'The messages of group p_conversation the caller may read, newest first: an active member only; from her joined_at '
  'on when the group''s history is since_join; without those of a member she may not see (block either way, banned) and '
  'without system lines about one. p_message (with p_one) narrows to one message, p_before / p_after bound created_at, p_limit '
  'cuts the page (null = all); p_one makes p_message wanted (a null one finds nothing, never everything). Internal: every '
  'group read goes through it.';

revoke all on function public.group_messages_readable(uuid, uuid, timestamptz, timestamptz, integer, boolean) from public, anon, authenticated;

-- As in 20261110120000_conversations.sql (with its paging and the clamp of the limit), for both kinds: a group through
-- group_messages_readable. A group she is not in reads like a conversation that is not there.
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
      select * from public.group_messages_readable(p_conversation, null, p_before, p_after, v_limit);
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

-- One message she may read: the reply fetch (the thread resolves a quote it has not loaded). No row for a message of
-- another conversation, one she may not read (a group's window, a member across a block) or none at all.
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
    return query select * from public.group_messages_readable(v_conversation, p_id, p_one => true);
  else
    return query select m.* from public.messages m
                  where m.id = p_id and public.conversation_party(m.conversation_id);
  end if;
end;
$$;

comment on function public.conversation_message(uuid) is
  'One message the caller may read (1:1: she is a party, as messages_select_parties; a group: group_messages_readable), '
  'or no row. The reply fetch. Raises not_signed_in.';

revoke all on function public.conversation_message(uuid) from public, anon;
grant execute on function public.conversation_message(uuid) to authenticated;

-- The reactions of a conversation she may read, for both kinds: 1:1 the two members' (blocks and bans end it as they
-- end the messages); a group the reactions on the messages she may read by members she may see. Written straight into
-- the table by the member, read here.
create or replace function public.conversation_reactions(p_conversation uuid)
returns table (message_id uuid, account_id uuid, emoji text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  if exists (select 1 from public.conversations c where c.id = p_conversation and c.kind = 'group') then
    if not public.group_member_active(p_conversation, auth.uid()) then
      raise exception 'message_conversation_unavailable' using errcode = 'check_violation';
    end if;
    return query
      select r.message_id, r.account_id, r.emoji, r.created_at
        from public.group_messages_readable(p_conversation) m
        join public.message_reactions r on r.message_id = m.id
       where r.account_id in (select v from public.group_visible_members(p_conversation) v)
       order by r.created_at, r.message_id;
    return;
  end if;

  if not public.conversation_party(p_conversation) then
    raise exception 'message_conversation_unavailable' using errcode = 'check_violation';
  end if;
  return query
    select r.message_id, r.account_id, r.emoji, r.created_at
      from public.messages m
      join public.message_reactions r on r.message_id = m.id
     where m.conversation_id = p_conversation
     order by r.created_at, r.message_id;
end;
$$;

comment on function public.conversation_reactions(uuid) is
  'The reactions on the messages of conversation p_conversation that the caller may read (message_id, account_id, '
  'emoji, created_at). Raises not_signed_in, message_conversation_unavailable.';

revoke all on function public.conversation_reactions(uuid) from public, anon;
grant execute on function public.conversation_reactions(uuid) to authenticated;

-- ----------------------------------------------------------------- reactions

-- As in 20270224120000_message_reactions.sql; a group's message: she may write into the group and read the message
-- (a message before her window or by a member across a block is no message for her).
create or replace function public.message_reaction_allowed(p_message uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select exists (select 1 from public.messages m
                   join public.conversations c on c.id = m.conversation_id
                  where m.id = p_message
                    and m.kind <> 'system'
                    and case when c.kind = 'group'
                             then exists (select 1 from public.group_messages_readable(c.id, m.id, p_one => true))
                             else public.conversation_partner(c.id) is not null end);
$$;

-- message_reaction_visible stays as it is: conversation_party is false for a group, so the table gives no group
-- reaction a direct read (the others' come from conversation_reactions, which applies her window and the block filter
-- once). Her own reaction on a message she may read she reads straight: an upsert (`on conflict do update`, what the
-- app sends) needs the existing row to pass the select policy too, and it is her own row.
drop policy message_reactions_select_parties on public.message_reactions;
create policy message_reactions_select_parties on public.message_reactions
  for select to authenticated
  using (public.message_reaction_visible(message_id)
         or (account_id = (select auth.uid()) and public.message_reaction_allowed(message_id)));

-- ------------------------------------------------------------------ sending

-- As in 20270327120000_message_reply.sql, with the write gate asked of conversation_writable (1:1: the partner rule, as
-- before; a group: an active member), and a reply in a group to a message she may read.
create or replace function public.post_message(
  p_conversation uuid, p_kind text, p_body text, p_client_id uuid,
  p_media_kind text default null, p_media_path text default null,
  p_media_width integer default null, p_media_height integer default null,
  p_media_url text default null,
  p_media_duration_ms integer default null, p_media_peaks smallint[] default null,
  p_reply_to uuid default null)
returns public.messages
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.messages;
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

  -- The message she answers has to be one of this conversation's: a quote never
  -- reaches across conversations (nor at a message that is not there at all). In a
  -- group also one she may read: not before her window, not by a member across a block.
  if p_reply_to is not null
     and not (case when exists (select 1 from public.conversations c where c.id = p_conversation and c.kind = 'group')
                   then exists (select 1 from public.group_messages_readable(p_conversation, p_reply_to, p_one => true))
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
                               media_duration_ms, media_peaks, reply_to)
  values (p_conversation, v_uid, p_kind, p_body, p_client_id,
          greatest(clock_timestamp(),
                   (select max(m.created_at) + interval '1 microsecond'
                      from public.messages m where m.conversation_id = p_conversation)),
          p_media_kind, p_media_path, p_media_width, p_media_height, p_media_url,
          p_media_duration_ms, p_media_peaks, p_reply_to)
  returning * into v_row;
  return v_row;
end;
$$;

-- As in 20261110130000_member_phones.sql: a number is shared in a 1:1 chat only (D14).
create or replace function public.share_phone(p_conversation uuid, p_client_id uuid)
returns public.messages
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_phone text;
  v_row public.messages;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  -- No number goes into a group (D14). Told only to a member of it: to anybody else the group is not there.
  if exists (select 1 from public.conversations c where c.id = p_conversation and c.kind = 'group') then
    if public.conversation_writable(p_conversation) then
      raise exception 'message_phone_group' using errcode = 'check_violation';
    end if;
    raise exception 'message_conversation_unavailable' using errcode = 'check_violation';
  end if;

  -- A retry of a share that went through returns it, even if she has since
  -- removed the number.
  select * into v_row from public.messages
   where sender_id = v_uid and client_id = p_client_id and kind = 'phone_share'
     and conversation_id = p_conversation;
  if found then
    return v_row;
  end if;

  select phone into v_phone from public.member_phones where profile_id = v_uid;
  if v_phone is null then
    -- Only for a conversation she may write into: nobody else learns from
    -- this whether she has a number stored.
    if public.conversation_partner(p_conversation) is null then
      raise exception 'message_conversation_unavailable' using errcode = 'check_violation';
    end if;
    raise exception 'phone_missing' using errcode = 'check_violation';
  end if;

  return public.post_message(p_conversation, 'phone_share', v_phone, p_client_id);
end;
$$;

-- ----------------------------------------------------------------- the cursor

-- As in 20261201140000_account_deletion.sql for a 1:1 conversation. A group has no read receipts (D9): `read_at` is
-- never set; her cursor moves instead (`last_read_at = greatest(last_read_at, p_up_to)`, never beyond now), and the
-- count is the messages it newly covers: not hers, not system lines, readable for her. A member who left reads
-- nothing, so she marks nothing.
create or replace function public.mark_read(p_conversation uuid, p_up_to timestamptz default null)
returns integer
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_now timestamptz := clock_timestamp();
  v_count integer;
  v_old timestamptz;
  v_to timestamptz;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  if exists (select 1 from public.conversations c where c.id = p_conversation and c.kind = 'group') then
    if not public.group_member_active(p_conversation, v_uid) then
      raise exception 'message_conversation_unavailable' using errcode = 'check_violation';
    end if;
    select m.last_read_at into v_old from public.chat_group_members m
     where m.conversation_id = p_conversation and m.member_id = v_uid
       for update;
    v_to := least(coalesce(p_up_to, v_now), v_now);
    if v_old is not null and v_to <= v_old then
      return 0;
    end if;
    update public.chat_group_members m
       set last_read_at = greatest(m.last_read_at, v_to)
     where m.conversation_id = p_conversation and m.member_id = v_uid;
    select count(*)::integer into v_count
      from public.group_messages_readable(p_conversation, null, null, v_old) r
     where r.created_at <= v_to
       and r.kind <> 'system'
       and r.sender_id is distinct from v_uid;
    return v_count;
  end if;

  -- Reading, not writing: also in a departed conversation.
  if not public.conversation_party(p_conversation) then
    raise exception 'message_conversation_unavailable' using errcode = 'check_violation';
  end if;

  -- The other member's messages only (anonymised ones included): never her
  -- own, never a system line.
  update public.messages
     set read_at = v_now
   where conversation_id = p_conversation
     and kind <> 'system'
     and sender_id is distinct from v_uid
     and read_at is null
     and created_at <= coalesce(p_up_to, v_now);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ------------------------------------------------------------------- the bucket

-- As in 20270112120000_chat_media.sql; a group's path: an active member reads the object of a message she may read
-- (messages_media_path_idx is unique) and her own upload, which has no message yet.
create or replace function public.chat_media_readable(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select coalesce((
    select case when c.kind = 'group' then
             public.group_member_active(c.id, auth.uid())
             and (split_part(p_name, '/', 2) = auth.uid()::text
                  or exists (select 1 from public.messages m
                               cross join lateral public.group_messages_readable(c.id, m.id, p_one => true) r
                              where m.media_path = p_name and m.conversation_id = c.id))
           else coalesce(public.conversation_party(c.id), false) end
      from public.conversations c
     where c.id = public.chat_media_conversation(p_name)), false);
$$;

-- As in 20270310120000_chat_voice.sql; she writes into a group's folder as an active member.
create or replace function public.chat_media_writable(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select auth.uid() is not null
     and p_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|webp|gif|m4a|webm|ogg)$'
     and split_part(p_name, '/', 2) = auth.uid()::text
     and public.conversation_writable(public.chat_media_conversation(p_name));
$$;

-- ------------------------------------------------------ live and push: skip a group

-- As in 20261201140000_account_deletion.sql, which sent to member_a and member_b. A group's members come with G2
-- (the fan-out to every active member's topic); until then nothing is sent.
create or replace function public.messages_broadcast_new()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v public.conversations;
begin
  select * into v from public.conversations where id = new.conversation_id;
  if v.id is null or v.kind = 'group' then
    return null;
  end if;
  if v.member_a is not null and v.member_b is not null and public.blocked_between(v.member_a, v.member_b) then
    return null;
  end if;
  if v.member_a is not null then
    perform realtime.send(to_jsonb(new), 'message.new', public.member_topic(v.member_a), true);
  end if;
  if v.member_b is not null then
    perform realtime.send(to_jsonb(new), 'message.new', public.member_topic(v.member_b), true);
  end if;
  return null;
end;
$$;

-- As in 20270224120000_message_reactions.sql; same skip.
create or replace function public.message_reactions_broadcast()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  r public.message_reactions := coalesce(new, old);
  v public.conversations;
  v_payload jsonb;
begin
  select c.* into v
    from public.messages m
    join public.conversations c on c.id = m.conversation_id
   where m.id = r.message_id;
  if v.id is null or v.kind = 'group' then
    return null;
  end if;
  if v.member_a is not null and v.member_b is not null and public.blocked_between(v.member_a, v.member_b) then
    return null;
  end if;
  v_payload := jsonb_build_object(
    'message_id', r.message_id,
    'conversation_id', v.id,
    'account_id', r.account_id,
    'emoji', case when tg_op = 'DELETE' then null else r.emoji end,
    'created_at', case when tg_op = 'DELETE' then now() else r.created_at end);
  if v.member_a is not null then
    perform realtime.send(v_payload, 'message.reaction', public.member_topic(v.member_a), true);
  end if;
  if v.member_b is not null then
    perform realtime.send(v_payload, 'message.reaction', public.member_topic(v.member_b), true);
  end if;
  return null;
end;
$$;

-- As in 20270112120000_chat_media.sql; a group's message is no push yet (G5): its null members would reach
-- push_enqueue as a null recipient.
create or replace function public.messages_push()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v public.conversations;
begin
  if new.sender_id is null or new.kind = 'system' then
    return null;
  end if;
  begin
    select * into v from public.conversations where id = new.conversation_id;
    if v.kind = 'group' then
      return null;
    end if;
    perform public.push_enqueue(
      case when v.member_a = new.sender_id then v.member_b
           when v.member_b = new.sender_id then v.member_a end,
      'message', new.sender_id, new.conversation_id,
      case when new.kind = 'media' then new.media_kind end);
  exception when others then
    raise warning 'push: message % not queued: %', new.id, sqlerrm;
  end;
  return null;
end;
$$;

-- ------------------------------------------------------------ system lines

-- A system line in a group, stamped after the conversation's newest message under the conversation's lock, as
-- post_message stamps a message (so a line made in the same instant as a message sorts after it). Internal.
create or replace function public.group_system_line(
  p_conversation uuid, p_key text, p_actor uuid, p_subject uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('message_conversation:' || p_conversation::text, 0));
  insert into public.messages (conversation_id, sender_id, kind, body, actor_id, subject_id, created_at)
  values (p_conversation, null, 'system', p_key, p_actor, p_subject,
          greatest(clock_timestamp(),
                   (select max(m.created_at) + interval '1 microsecond'
                      from public.messages m where m.conversation_id = p_conversation)));
end;
$$;

revoke all on function public.group_system_line(uuid, text, uuid, uuid) from public, anon, authenticated;

-- Takes the lock that serialises everything that changes a group's members (the cap and the last-admin rule are
-- checked under it). Internal.
create or replace function public.group_lock(p_conversation uuid)
returns void
language sql
security definer
set search_path = public, pg_catalog
as $$
  select pg_advisory_xact_lock(hashtextextended('chat_group:' || p_conversation::text, 0));
$$;

revoke all on function public.group_lock(uuid) from public, anon, authenticated;

-- A member she may add or start with: an accepted connection of the caller's whom she may see both ways, not a hidden
-- admin (nobody is told that one is hidden: it reads like a connection that is not). Internal; the caller is auth.uid().
create or replace function public.group_may_add(p_member uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select public.feed_is_friend(p_member)
     and public.visible_between(auth.uid(), p_member)
     and public.visible_between(p_member, auth.uid())
     and not public.profile_hidden(p_member);
$$;

revoke all on function public.group_may_add(uuid) from public, anon, authenticated;

-- The lock of one member's making and adding (the daily limits are checked under it, so two groups at once cannot both
-- pass them), and what she has used of them in the last 24 hours (her older rows are dropped here). Internal.
create or replace function public.group_rate_used(p_member uuid, p_kind text)
returns integer
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('chat_group_rate:' || p_member::text, 0));
  delete from public.chat_group_rate_log l where l.actor_id = p_member and l.created_at < now() - interval '24 hours';
  return coalesce((select sum(l.n) from public.chat_group_rate_log l
                    where l.actor_id = p_member and l.kind = p_kind), 0)::integer;
end;
$$;

revoke all on function public.group_rate_used(uuid, text) from public, anon, authenticated;

-- ------------------------------------------------------------------ create_group

create or replace function public.create_group(p_title text, p_members uuid[], p_client_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_title text := btrim(coalesce(p_title, ''), E' \t\n\r');
  v_members uuid[];
  v_member uuid;
  v_id uuid;
  v_now timestamptz;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_client_id is null then
    raise exception 'group_client_id_required' using errcode = 'check_violation';
  end if;

  -- One creation at a time per member: two tries of the same group meet one row, not a unique violation.
  perform pg_advisory_xact_lock(hashtextextended('chat_group_rate:' || v_uid::text, 0));

  -- Made already (a retry after a lost answer): the same group, whatever has happened since. Before every other rule.
  select g.conversation_id into v_id from public.chat_groups g
   where g.created_by = v_uid and g.client_id = p_client_id;
  if found then
    return v_id;
  end if;

  if not public.profile_is_complete(v_uid) or public.is_banned(v_uid) then
    raise exception 'group_not_allowed' using errcode = 'check_violation';
  end if;
  if public.profile_hidden(v_uid) then
    raise exception 'group_member_hidden' using errcode = 'check_violation';
  end if;
  if char_length(v_title) not between 1 and 60 then
    raise exception 'group_title_invalid' using errcode = 'check_violation';
  end if;

  select coalesce(array_agg(distinct m), '{}') into v_members
    from unnest(p_members) m
   where m is not null and m <> v_uid;
  if cardinality(v_members) < 2 then
    raise exception 'group_members_too_few' using errcode = 'check_violation';
  end if;
  if cardinality(v_members) > 29 then
    raise exception 'group_too_many' using errcode = 'check_violation';
  end if;

  -- 10 groups and 60 added members a day (the members she makes a group with count as added), from the log, which
  -- outlives a deleted group, under her lock.
  if public.group_rate_used(v_uid, 'group') >= 10
     or public.group_rate_used(v_uid, 'add') + cardinality(v_members) > 60 then
    raise exception 'group_rate_limited' using errcode = 'check_violation';
  end if;

  foreach v_member in array v_members loop
    if not public.group_may_add(v_member) then
      raise exception 'group_not_connected' using errcode = 'check_violation';
    end if;
  end loop;

  v_now := clock_timestamp();
  insert into public.conversations (kind) values ('group') returning id into v_id;
  insert into public.chat_groups (conversation_id, title, history, created_by, client_id)
  values (v_id, v_title, 'since_join', v_uid, p_client_id);
  insert into public.chat_group_members (conversation_id, member_id, role, added_by, joined_at, last_read_at)
  values (v_id, v_uid, 'admin', null, v_now, v_now);
  insert into public.chat_group_members (conversation_id, member_id, role, added_by, joined_at, last_read_at)
  select v_id, m, 'member', v_uid, v_now, v_now from unnest(v_members) m;
  perform public.group_system_line(v_id, 'group_created', v_uid, null);
  insert into public.chat_group_rate_log (actor_id, kind, n) values (v_uid, 'group', 1), (v_uid, 'add', cardinality(v_members));
  return v_id;
end;
$$;

comment on function public.create_group(text, uuid[], uuid) is
  'Makes a group by hand (D3, D13): a name of 1–60 characters, 2–29 other members, each an accepted connection of the '
  'caller''s whom she may see both ways (not a hidden admin); she is its admin, the others are in at once, history is '
  'since_join, the first line is group_created. 10 groups and 60 added members (the ones she starts with count) per 24 hours, from a log that outlives a deleted group; idempotent on (caller, p_client_id): a retry '
  'returns the same conversation. Returns the conversation id. Raises not_signed_in, group_client_id_required, '
  'group_not_allowed, group_member_hidden, group_title_invalid, group_members_too_few, group_too_many, '
  'group_rate_limited, group_not_connected.';

revoke all on function public.create_group(text, uuid[], uuid) from public, anon;
grant execute on function public.create_group(text, uuid[], uuid) to authenticated;

-- ----------------------------------------------------------- add_group_members

create or replace function public.add_group_members(p_conversation uuid, p_members uuid[])
returns integer
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_members uuid[];
  v_member uuid;
  v_new uuid[] := '{}';
  v_now timestamptz;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  perform public.group_lock(p_conversation);
  v_role := public.group_active_role(p_conversation, v_uid);
  if v_role is null then
    raise exception 'group_unavailable' using errcode = 'check_violation';
  end if;
  if v_role <> 'admin' then
    raise exception 'group_not_admin' using errcode = 'check_violation';
  end if;
  if public.profile_hidden(v_uid) then
    raise exception 'group_member_hidden' using errcode = 'check_violation';
  end if;

  select coalesce(array_agg(distinct m), '{}') into v_members
    from unnest(p_members) m
   where m is not null and m <> v_uid;
  if cardinality(v_members) < 1 then
    raise exception 'group_members_too_few' using errcode = 'check_violation';
  end if;

  foreach v_member in array v_members loop
    if not public.group_may_add(v_member) then
      raise exception 'group_not_connected' using errcode = 'check_violation';
    end if;
    -- One who is in already is no refusal: a second tap, a second device.
    if not exists (select 1 from public.chat_group_members m
                    where m.conversation_id = p_conversation and m.member_id = v_member and m.left_at is null) then
      v_new := v_new || v_member;
    end if;
  end loop;
  if cardinality(v_new) = 0 then
    return 0;
  end if;

  if (select count(*) from public.chat_group_members m
       where m.conversation_id = p_conversation and m.left_at is null) + cardinality(v_new) > 30 then
    raise exception 'group_full' using errcode = 'check_violation';
  end if;
  -- Under her own lock after the group's (always in that order), from the log: two groups at once cannot both pass.
  if public.group_rate_used(v_uid, 'add') + cardinality(v_new) > 60 then
    raise exception 'group_rate_limited' using errcode = 'check_violation';
  end if;

  -- A member who left or was removed comes back as an update, with a new joined_at (so a since_join group does not
  -- show her what was said while she was away) and as a plain member.
  v_now := clock_timestamp();
  insert into public.chat_group_members (conversation_id, member_id, role, added_by, joined_at, last_read_at)
  select p_conversation, m, 'member', v_uid, v_now, v_now from unnest(v_new) m
  on conflict (conversation_id, member_id) do update
     set role = 'member', added_by = excluded.added_by, joined_at = excluded.joined_at,
         left_at = null, left_reason = null, last_read_at = excluded.last_read_at;

  foreach v_member in array v_new loop
    perform public.group_system_line(p_conversation, 'group_added', v_uid, v_member);
  end loop;
  insert into public.chat_group_rate_log (actor_id, kind, n) values (v_uid, 'add', cardinality(v_new));
  return cardinality(v_new);
end;
$$;

comment on function public.add_group_members(uuid, uuid[]) is
  'An admin adds members directly (D3): each an accepted connection of hers whom she may see both ways (not a hidden '
  'admin), not active already (one who is in is skipped), at most 30 active members in all (D4, under the group''s '
  'lock), 60 added members per 24 hours; a member who left or was removed may be added back. A group_added line per '
  'member (the push comes with G5). Returns how many came in. Raises not_signed_in, group_unavailable, group_not_admin, '
  'group_member_hidden, group_members_too_few, group_not_connected, group_full, group_rate_limited.';

revoke all on function public.add_group_members(uuid, uuid[]) from public, anon;
grant execute on function public.add_group_members(uuid, uuid[]) to authenticated;

-- -------------------------------------------------------- remove_group_member

create or replace function public.remove_group_member(p_conversation uuid, p_member uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  perform public.group_lock(p_conversation);
  v_role := public.group_active_role(p_conversation, v_uid);
  if v_role is null then
    raise exception 'group_unavailable' using errcode = 'check_violation';
  end if;
  if v_role <> 'admin' then
    raise exception 'group_not_admin' using errcode = 'check_violation';
  end if;
  if p_member is not distinct from v_uid then
    raise exception 'group_remove_self' using errcode = 'check_violation';
  end if;

  update public.chat_group_members m
     set left_at = clock_timestamp(), left_reason = 'removed'
   where m.conversation_id = p_conversation and m.member_id = p_member and m.left_at is null;
  if not found then
    raise exception 'group_member_unavailable' using errcode = 'check_violation';
  end if;
  perform public.group_system_line(p_conversation, 'group_removed', v_uid, p_member);
end;
$$;

comment on function public.remove_group_member(uuid, uuid) is
  'An admin removes a member (not herself: she leaves): left_reason removed, the line group_removed. The removed '
  'member reads nothing of the group any more; an admin may add her back. Raises not_signed_in, group_unavailable, '
  'group_not_admin, group_remove_self, group_member_unavailable.';

revoke all on function public.remove_group_member(uuid, uuid) from public, anon;
grant execute on function public.remove_group_member(uuid, uuid) to authenticated;

-- ------------------------------------------------------------------ leave_group

create or replace function public.leave_group(p_conversation uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_next uuid;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  perform public.group_lock(p_conversation);
  -- Her own row: she may leave also while banned or incomplete (group_member_active would refuse), but not twice.
  select m.role into v_role from public.chat_group_members m
   where m.conversation_id = p_conversation and m.member_id = v_uid and m.left_at is null;
  if not found then
    raise exception 'group_unavailable' using errcode = 'check_violation';
  end if;

  update public.chat_group_members m
     set left_at = clock_timestamp(), left_reason = 'left'
   where m.conversation_id = p_conversation and m.member_id = v_uid;

  -- Nobody left: the group goes (its messages and files through the trash and the sweep).
  if not exists (select 1 from public.chat_group_members m
                  where m.conversation_id = p_conversation and m.left_at is null) then
    delete from public.conversations where id = p_conversation;
    return;
  end if;

  -- The last admin leaves: the longest member (the earliest joined_at) becomes admin, so a group always has one.
  if v_role = 'admin'
     and not exists (select 1 from public.chat_group_members m
                      where m.conversation_id = p_conversation and m.role = 'admin'
                        and public.group_member_active(m.conversation_id, m.member_id)) then
    select m.member_id into v_next from public.chat_group_members m
     where m.conversation_id = p_conversation
       and public.group_member_active(m.conversation_id, m.member_id)
     order by m.joined_at, m.member_id
     limit 1;
    if v_next is not null then
      update public.chat_group_members m set role = 'admin'
       where m.conversation_id = p_conversation and m.member_id = v_next;
    end if;
  end if;

  perform public.group_system_line(p_conversation, 'group_left', v_uid, null);
  if v_next is not null then
    perform public.group_system_line(p_conversation, 'group_admin', null, v_next);
  end if;
end;
$$;

comment on function public.leave_group(uuid) is
  'The caller leaves her group: left_reason left, the line group_left (actor: her); the group disappears from her '
  'list and she reads nothing of it any more, her messages stay under her name. The last admin leaving makes the '
  'longest member admin (the line group_admin); nobody left: the group is deleted. Raises not_signed_in, '
  'group_unavailable.';

revoke all on function public.leave_group(uuid) from public, anon;
grant execute on function public.leave_group(uuid) to authenticated;

-- ------------------------------------------------------------------ rename_group

create or replace function public.rename_group(p_conversation uuid, p_title text)
returns text
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_title text := btrim(coalesce(p_title, ''), E' \t\n\r');
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  perform public.group_lock(p_conversation);
  v_role := public.group_active_role(p_conversation, v_uid);
  if v_role is null then
    raise exception 'group_unavailable' using errcode = 'check_violation';
  end if;
  if v_role <> 'admin' then
    raise exception 'group_not_admin' using errcode = 'check_violation';
  end if;
  if char_length(v_title) not between 1 and 60 then
    raise exception 'group_title_invalid' using errcode = 'check_violation';
  end if;

  -- The same name again says nothing.
  update public.chat_groups g set title = v_title
   where g.conversation_id = p_conversation and g.title is distinct from v_title;
  if found then
    perform public.group_system_line(p_conversation, 'group_renamed', v_uid, null);
  end if;
  return v_title;
end;
$$;

comment on function public.rename_group(uuid, text) is
  'An admin renames the group (1–60 characters, trimmed); the line group_renamed, none when the name does not change. '
  'Returns the name. Raises not_signed_in, group_unavailable, group_not_admin, group_title_invalid.';

revoke all on function public.rename_group(uuid, text) from public, anon;
grant execute on function public.rename_group(uuid, text) to authenticated;

-- --------------------------------------------------------------- set_group_admin

create or replace function public.set_group_admin(p_conversation uuid, p_member uuid, p_admin boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_target text;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_admin is null then
    raise exception 'group_unavailable' using errcode = 'check_violation';
  end if;

  perform public.group_lock(p_conversation);
  v_role := public.group_active_role(p_conversation, v_uid);
  if v_role is null then
    raise exception 'group_unavailable' using errcode = 'check_violation';
  end if;
  if v_role <> 'admin' then
    raise exception 'group_not_admin' using errcode = 'check_violation';
  end if;

  select m.role into v_target from public.chat_group_members m
   where m.conversation_id = p_conversation and m.member_id = p_member and m.left_at is null;
  if not found then
    raise exception 'group_member_unavailable' using errcode = 'check_violation';
  end if;

  if p_admin then
    -- Any member may be made admin; one who is admin already says nothing.
    if v_target <> 'admin' then
      update public.chat_group_members m set role = 'admin'
       where m.conversation_id = p_conversation and m.member_id = p_member;
      perform public.group_system_line(p_conversation, 'group_admin', v_uid, p_member);
    end if;
  elsif v_target = 'admin' then
    -- Any admin may be taken back, also another admin and herself, as long as one admin stays.
    if not exists (select 1 from public.chat_group_members m
                    where m.conversation_id = p_conversation and m.role = 'admin' and m.member_id <> p_member
                      and public.group_member_active(m.conversation_id, m.member_id)) then
      raise exception 'group_last_admin' using errcode = 'check_violation';
    end if;
    update public.chat_group_members m set role = 'member'
     where m.conversation_id = p_conversation and m.member_id = p_member;
    perform public.group_system_line(p_conversation, 'group_admin_removed', v_uid, p_member);
  end if;
end;
$$;

comment on function public.set_group_admin(uuid, uuid, boolean) is
  'An admin makes any active member admin (the line group_admin) or takes an admin back (group_admin_removed), '
  'another admin or herself, as long as one admin stays (group_last_admin); a member who is no admin cannot do '
  'either (group_not_admin). Nothing happens, and nothing is said, when the member is in the role already. Raises '
  'not_signed_in, group_unavailable, group_not_admin, group_member_unavailable, group_last_admin.';

revoke all on function public.set_group_admin(uuid, uuid, boolean) from public, anon;
grant execute on function public.set_group_admin(uuid, uuid, boolean) to authenticated;

-- -------------------------------------------------------------------- group_info

create or replace function public.group_info(p_conversation uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_me public.chat_group_members;
  v_group public.chat_groups;
  v_members jsonb;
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

  -- The members she may see (herself included): active, and no block either way, not banned, not a hidden admin: the
  -- Feed's joiners sheet leaves her out the same way, so a member who hid herself after she was in has no row, no name
  -- and no face for the others (and her messages are not read by them, group_visible_members).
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
    'members', v_members);
end;
$$;

comment on function public.group_info(uuid) is
  'A group for its active members: conversation_id, title, photo_path, book, source_post_id (only when she may read '
  'the call''s post), history, entry_closed, created_at, her role, muted_until, can_manage (an admin), the members she '
  'may see (herself included; no block either way, not banned; id, name, avatar_path, updated_at, role, joined_at, '
  'by joining, then name) and member_count, which is that list''s length: what she sees. Raises not_signed_in, group_unavailable.';

revoke all on function public.group_info(uuid) from public, anon;
grant execute on function public.group_info(uuid) to authenticated;
