-- Buddy reads in the database (docs/plans/groups.md, G11, D18–D23, "Buddy reads: one book and its chapters inside a group").
--
-- A buddy read is one book and its chapters inside a group, run by the group's admins (D21); each chapter is a comment
-- thread. A comment is a group message with a `chapter_id`, so everything the group chat has (post_message, the queue's
-- idempotency, the rate, replies, reactions, the live fan-out, D6, D7 reports and the Orga's hide, deletion, export) is
-- reused. Nothing here tracks reading: the one thing she records is her marker „Bis Kapitel n gelesen“ (D19).
--
--   buddy_reads, buddy_read_chapters, buddy_read_marks, buddy_read_cursors     four tables, no grant, read through functions
--   messages.chapter_id / spoiler      a chapter comment (photo and GIF yes, voice no: D20); spoiler only on a comment
--   messages.buddy_read_id             the system line buddy_read_started names the read it is about
--   group_messages_readable()          + p_chapter / p_with_chapters: the group chat never shows a chapter comment (so inbox(),
--                                      inbox_summary() and mark_read() of the chat ignore them), a thread shows its own; D23: a
--                                      later joiner reads every chapter thread in full, whatever the group's history window
--   post_message / send_message / send_media / send_gif / send_voice / send_book   + p_chapter (+ p_spoiler); voice refused
--   conversation_messages / conversation_reactions / mark_read                      + p_chapter; mark_read moves the chapter's cursor
--   create_buddy_read, set_buddy_chapters, rename_buddy_chapter, add_buddy_chapter, remove_buddy_chapter,
--   finish_buddy_read, archive_buddy_read, reopen_buddy_read                        admins only (D21), at most three active
--   set_buddy_mark, buddy_read, group_buddy_reads                                   her marker, the screen, the pill
--   create_buddy_group()               makes the first buddy read through group_first_buddy_read (the seam of G6); the backfill
--                                      below gives every group made from a call before this file its buddy read
--   push kind chapter_reply            D22: only the writer of the comment that was answered; notification_prefs.buddy_replies
--   message.new carries chapter_id and spoiler (it is the row); buddy_read.changed {buddy_read_id, conversation_id}
--   send_book / message_book_valid     a card in the group chat may point at a chapter (book.chapter_id)
--   report_chat_message()              D7: the excerpt names the chapter („Kapitel 7, Effi Briest“)
--   export_my_data()                   her chapter comments with their chapter and book, her markers
--
-- Every function that is created again here starts from its body on main (the newest one: the local database says which it
-- is); the small changes to the big ones (push_wanted, push_delivery, export_my_data, report_chat_message, the reaction fan-out)
-- are made to the live body with replace(), which fails the migration when the text it looks for is not there.
-- messages, conversations and push_events are hot tables: lock_timeout, constraints NOT VALID and validated afterwards.

set lock_timeout = '3s';
set statement_timeout = '60s';

-- ------------------------------------------------------------------ the tables

create table public.buddy_reads (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.chat_groups on delete cascade,
  source_post_id  uuid unique references public.feed_book_posts (post_id) on delete set null,
  book_title      text not null,
  book_author     text,
  book_cover      text,
  book_isbn       text,
  status          text not null default 'active',
  chapters_from   text,
  created_by      uuid references public.profiles on delete set null,
  client_id       uuid,
  created_at      timestamptz not null default clock_timestamp(),
  finished_at     timestamptz,
  archived_at     timestamptz,
  constraint buddy_reads_title_len check (char_length(book_title) between 1 and 200),
  constraint buddy_reads_author_len check (book_author is null or char_length(book_author) between 1 and 200),
  constraint buddy_reads_cover check (book_cover is null or book_cover ~ '^books/[0-9a-f]{32}\.(jpg|png|webp)$'),
  constraint buddy_reads_isbn check (book_isbn is null or book_isbn ~ '^([0-9]{13}|[0-9]{9}[0-9Xx])$'),
  constraint buddy_reads_status check (status in ('active', 'finished', 'archived')),
  constraint buddy_reads_chapters_from check (chapters_from is null or chapters_from in ('count', 'pages')),
  constraint buddy_reads_client_once unique (created_by, client_id)
);

comment on table public.buddy_reads is
  'One book read together inside a group (G11): a snapshot of the book (title, author, our cover, ISBN as feed_book_posts holds '
  'them), a status (active; finished: threads still writable; archived: read-only), how its chapters were made (count or pages; '
  'null: not divided yet) and the call it was made for (source_post_id, null once the call is gone; the read goes on). Run by '
  'the group''s admins only (D21), at most three active per group. No grant: read and written by security-definer functions.';

create index buddy_reads_conversation_idx on public.buddy_reads (conversation_id);
create index buddy_reads_created_by_idx on public.buddy_reads (created_by);

create table public.buddy_read_chapters (
  id            uuid primary key default gen_random_uuid(),
  buddy_read_id uuid not null references public.buddy_reads on delete cascade,
  position      smallint not null,
  kind          text not null default 'chapter',
  title         text not null,
  start_page    integer,
  end_page      integer,
  constraint buddy_read_chapters_position check (position between 1 and 101),
  constraint buddy_read_chapters_kind check (kind in ('chapter', 'end')),
  constraint buddy_read_chapters_title_len check (char_length(title) between 1 and 120),
  constraint buddy_read_chapters_pages check (
    (start_page is null) = (end_page is null)
    and (start_page is null or (start_page between 1 and 10000 and end_page between start_page and 10000))),
  -- Deferred: a removal renumbers the chapters after it, an addition moves „Das ganze Buch“ one down, in one statement each.
  constraint buddy_read_chapters_position_once unique (buddy_read_id, position) deferrable initially deferred
);

comment on table public.buddy_read_chapters is
  'A thread of a buddy read: a position (1…100, then „Das ganze Buch“ as kind end, always last, no gaps), a title, an optional '
  'page range. A chapter with comments cannot be removed. No grant.';

create unique index buddy_read_chapters_one_end_idx on public.buddy_read_chapters (buddy_read_id) where kind = 'end';

create table public.buddy_read_marks (
  buddy_read_id uuid not null references public.buddy_reads on delete cascade,
  member_id     uuid not null references public.profiles on delete cascade,
  read_through  smallint not null default 0,
  updated_at    timestamptz not null default now(),
  primary key (buddy_read_id, member_id),
  constraint buddy_read_marks_range check (read_through between 0 and 100)
);

comment on table public.buddy_read_marks is
  'Her marker „Bis Kapitel n gelesen“ (D19), one per member and read: the last chapter position she has read, 0 = not started. '
  'The one thing she records; the group sees it as her face on that chapter, never a page. Goes with her account. No grant.';

create index buddy_read_marks_member_idx on public.buddy_read_marks (member_id);

create table public.buddy_read_cursors (
  chapter_id   uuid not null references public.buddy_read_chapters on delete cascade,
  member_id    uuid not null references public.profiles on delete cascade,
  last_read_at timestamptz not null,
  primary key (chapter_id, member_id)
);

comment on table public.buddy_read_cursors is
  'The unread cursor of a member in one chapter thread (mark_read with p_chapter); without a row the cursor is her joined_at. '
  'Goes with her account. No grant.';

create index buddy_read_cursors_member_idx on public.buddy_read_cursors (member_id);

alter table public.buddy_reads enable row level security;
alter table public.buddy_read_chapters enable row level security;
alter table public.buddy_read_marks enable row level security;
alter table public.buddy_read_cursors enable row level security;
revoke all on public.buddy_reads, public.buddy_read_chapters, public.buddy_read_marks, public.buddy_read_cursors
  from anon, authenticated;

-- ------------------------------------------------------------------ messages

alter table public.messages
  add column chapter_id    uuid,
  add column spoiler       boolean not null default false,
  add column buddy_read_id uuid;

alter table public.messages
  add constraint messages_chapter_id_fkey foreign key (chapter_id)
    references public.buddy_read_chapters on delete cascade not valid,
  add constraint messages_buddy_read_id_fkey foreign key (buddy_read_id)
    references public.buddy_reads on delete cascade not valid;
alter table public.messages validate constraint messages_chapter_id_fkey;
alter table public.messages validate constraint messages_buddy_read_id_fkey;

comment on column public.messages.chapter_id is
  'A chapter comment: the thread of a buddy read''s chapter it belongs to. Null = the group chat (and every 1:1 message). A comment '
  'is text, a photo, a KLIPY GIF or a „Stelle“ card, never a voice message (D20, messages_chapter_kinds).';
comment on column public.messages.spoiler is
  'A chapter comment marked „Spoiler“: veiled for everybody until tapped (the app draws the veil). Chapter comments only.';
comment on column public.messages.buddy_read_id is
  'System line buddy_read_started only: the buddy read the line is about (the app words „Lena hat einen Buddy-Read gestartet: Emma.“).';

-- The chapter's thread (newest first) and the cascade from a chapter; the line's read.
create index messages_chapter_idx on public.messages (chapter_id, created_at desc) where chapter_id is not null;
create index messages_buddy_read_idx on public.messages (buddy_read_id) where buddy_read_id is not null;
-- The group chat's own reads (inbox()'s last line, the unread scans) skip the chapter comments: an index without them, so a thread's
-- volume never slows the chat.
create index messages_chat_idx on public.messages (conversation_id, created_at desc, id desc) where chapter_id is null;

alter table public.messages
  drop constraint messages_system_key,
  add constraint messages_system_key check (
    kind <> 'system'
    or (body in ('connected', 'host_opened',
                 'group_created', 'call_group_created', 'group_added', 'group_joined', 'group_left', 'group_removed',
                 'group_renamed', 'group_photo', 'group_admin', 'group_admin_removed',
                 'call_gone', 'call_chat_closed', 'call_chat_opened',
                 'buddy_read_started')
        and sender_id is null)) not valid,
  -- What a chapter comment can be (D20): text, a photo, a KLIPY GIF, the „Stelle“ card; never a voice message, a phone share
  -- or a „Lese gerade“ / „Gerade beendet“ card. A comment whose sender is gone (anonymised with her account: the photo's
  -- path is dropped) stays whatever it was.
  add constraint messages_chapter_kinds check (
    chapter_id is null
    or (kind <> 'system'
        and (sender_id is null
             or kind = 'text'
             or (kind = 'media'
                 and ((media_kind = 'image' and media_path is not null)
                      or (media_kind = 'gif' and media_url is not null)))
             or (kind = 'book' and book ->> 'status' = 'quote')))) not valid,
  add constraint messages_spoiler_chapter check (not spoiler or chapter_id is not null) not valid,
  add constraint messages_buddy_read_line check (
    buddy_read_id is null or (kind = 'system' and body = 'buddy_read_started')) not valid;
alter table public.messages validate constraint messages_system_key;
alter table public.messages validate constraint messages_chapter_kinds;
alter table public.messages validate constraint messages_spoiler_chapter;
alter table public.messages validate constraint messages_buddy_read_line;

-- push_events: the reply push; notification_prefs: its switch
alter table public.push_events drop constraint push_events_kind;
alter table public.push_events add constraint push_events_kind check (kind in (
  'message', 'request', 'accept',
  'feed_comment', 'feed_reply', 'feed_reaction', 'feed_poll_ended', 'feed_pinned', 'feed_friend_post',
  'orga_mail_cap', 'orga_mail_fallback', 'orga_mail_failed',
  'group_message', 'group_added', 'group_invite',
  'chapter_reply')) not valid;
alter table public.push_events validate constraint push_events_kind;

alter table public.notification_prefs add column buddy_replies boolean not null default true;

comment on column public.notification_prefs.buddy_replies is
  '„Antworten in Buddy-Reads“: a push when somebody answers her chapter comment (D22). On unless she turned it off; the group''s '
  'mute silences it too. No push for any other chapter comment.';

-- ------------------------------------------------------------------ the one read: chapters

-- As in 20270503120000_chat_groups_around.sql, plus the thread: p_chapter narrows to one chapter's comments, p_with_chapters
-- (no p_chapter) lets every message of the conversation through, chat and chapters (a lookup by id, a report, a reaction); without
-- either the group chat's own messages come back and a chapter comment never does, so inbox(), inbox_summary() and mark_read()
-- of the chat ignore them. D23: a chapter comment is read in full by a member who joined later, the history window is the chat's.
drop function public.group_messages_readable(uuid, uuid, timestamptz, timestamptz, integer, boolean, uuid, boolean);

create function public.group_messages_readable(
  p_conversation uuid, p_message uuid default null,
  p_before timestamptz default null, p_after timestamptz default null,
  p_limit integer default null, p_one boolean default false,
  p_not_by uuid default null, p_no_system boolean default false,
  p_chapter uuid default null, p_with_chapters boolean default false)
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
     and (p_not_by is null or msg.sender_id is distinct from p_not_by)
     and (not p_no_system or msg.kind <> 'system')
     and (p_before is null or msg.created_at < p_before)
     and (p_after is null or msg.created_at > p_after)
     and case when p_chapter is not null then msg.chapter_id = p_chapter
              when p_with_chapters then true
              else msg.chapter_id is null end
     and (me.history = 'all' or msg.created_at >= me.joined_at or msg.chapter_id is not null)
     and (msg.sender_id is null or msg.sender_id in (select id from seen))
     and (msg.kind <> 'system'
          or ((msg.actor_id is null or msg.actor_id in (select id from seen))
              and (msg.subject_id is null or msg.subject_id in (select id from seen))))
   order by msg.created_at desc, msg.id desc
   limit p_limit;
$$;

comment on function public.group_messages_readable(uuid, uuid, timestamptz, timestamptz, integer, boolean, uuid, boolean, uuid, boolean) is
  'The messages of group p_conversation the caller may read, newest first: an active member only; from her joined_at on when the '
  'group''s history is since_join (not for a chapter comment: every chapter thread is read in full, D23); without those of a '
  'member she may not see (block either way, banned, hidden) and without system lines about one. By default the group chat only: '
  'a chapter comment never comes back; p_chapter narrows to one chapter''s thread, p_with_chapters lets every message through. '
  'p_message (with p_one) narrows to one message, p_before / p_after bound created_at, p_limit cuts the page (null = all), '
  'p_not_by leaves out one sender, p_no_system the system lines; p_one makes p_message wanted (a null one finds nothing, never '
  'everything). Internal: every group read goes through it.';

revoke all on function public.group_messages_readable(uuid, uuid, timestamptz, timestamptz, integer, boolean, uuid, boolean, uuid, boolean)
  from public, anon, authenticated;

-- A chapter of this conversation (any status), for a read. Internal.
create function public.group_chapter_of(p_conversation uuid, p_chapter uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select exists (select 1 from public.buddy_read_chapters c
                   join public.buddy_reads b on b.id = c.buddy_read_id
                  where c.id = p_chapter and b.conversation_id = p_conversation);
$$;

revoke all on function public.group_chapter_of(uuid, uuid) from public, anon, authenticated;

-- ------------------------------------------------------------------ reads

-- As in 20270507120000_group_message_reports.sql (conversation_messages, G8), plus p_chapter: a group's chat (null) or one
-- chapter's thread.
drop function public.conversation_messages(uuid, timestamptz, integer, timestamptz);

create function public.conversation_messages(
  p_conversation uuid, p_before timestamptz default null, p_limit integer default 50, p_after timestamptz default null,
  p_chapter uuid default null)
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
    if p_chapter is not null and not public.group_chapter_of(p_conversation, p_chapter) then
      raise exception 'buddy_chapter_unavailable' using errcode = 'check_violation';
    end if;
    return query
      select (public.message_as_read(g)).*
        from public.group_messages_readable(p_conversation, null, p_before, p_after, v_limit, p_chapter => p_chapter) g;
    return;
  end if;

  if p_chapter is not null then
    raise exception 'buddy_chapter_unavailable' using errcode = 'check_violation';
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

comment on function public.conversation_messages(uuid, timestamptz, integer, timestamptz, uuid) is
  'A page of a conversation''s messages, newest first (1:1 as before; a group through group_messages_readable: her window, the '
  'block filter, hidden messages blanked). p_chapter null: the chat, in a group without its chapter comments; a chapter: that '
  'thread, in full for every member (D23). Raises not_signed_in, message_conversation_unavailable, buddy_chapter_unavailable.';

revoke all on function public.conversation_messages(uuid, timestamptz, integer, timestamptz, uuid) from public, anon;
grant execute on function public.conversation_messages(uuid, timestamptz, integer, timestamptz, uuid) to authenticated;

-- As in 20270507120000_group_message_reports.sql (G8): a quoted message may be a chapter comment, so every message of the group.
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
                   from public.group_messages_readable(v_conversation, p_id, p_one => true, p_with_chapters => true) g;
  else
    return query select m.* from public.messages m
                  where m.id = p_id and public.conversation_party(m.conversation_id);
  end if;
end;
$$;

-- As in 20270502120000_chat_groups.sql, plus p_chapter: the reactions on the chat's messages (null) or on one thread's.
drop function public.conversation_reactions(uuid);

create function public.conversation_reactions(p_conversation uuid, p_chapter uuid default null)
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
    if p_chapter is not null and not public.group_chapter_of(p_conversation, p_chapter) then
      raise exception 'buddy_chapter_unavailable' using errcode = 'check_violation';
    end if;
    return query
      select r.message_id, r.account_id, r.emoji, r.created_at
        from public.group_messages_readable(p_conversation, p_chapter => p_chapter) m
        join public.message_reactions r on r.message_id = m.id
       where r.account_id in (select v from public.group_visible_members(p_conversation) v)
       order by r.created_at, r.message_id;
    return;
  end if;

  if p_chapter is not null then
    raise exception 'buddy_chapter_unavailable' using errcode = 'check_violation';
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

revoke all on function public.conversation_reactions(uuid, uuid) from public, anon;
grant execute on function public.conversation_reactions(uuid, uuid) to authenticated;

-- As in 20270502120000_chat_groups.sql, plus the thread: a reaction on a chapter comment is allowed while its buddy read is not
-- archived (read-only), and the comment is one she may read (chapter comments included).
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
                             then exists (select 1 from public.group_messages_readable(c.id, m.id, p_one => true, p_with_chapters => true))
                                  and not exists (select 1 from public.buddy_read_chapters ch
                                                    join public.buddy_reads b on b.id = ch.buddy_read_id
                                                   where ch.id = m.chapter_id and b.status = 'archived')
                             else public.conversation_partner(c.id) is not null end);
$$;

-- As in 20270502120000_chat_groups.sql: a photo in a chapter thread is read like a photo of the group chat (any message of the
-- group she may read), so chapter comments count.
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
                               cross join lateral public.group_messages_readable(c.id, m.id, p_one => true, p_with_chapters => true) r
                              where m.media_path = p_name and m.conversation_id = c.id))
           else coalesce(public.conversation_party(c.id), false) end
      from public.conversations c
     where c.id = public.chat_media_conversation(p_name)), false);
$$;

-- ------------------------------------------------------------------ mark_read

-- As in 20270503120000_chat_groups_around.sql, plus p_chapter: a chapter's own cursor (buddy_read_cursors, without a row her
-- joined_at), never the chat's. Her other devices hear chapter.message.read (with the chapter_id), never message.read.
drop function public.mark_read(uuid, timestamptz);

create function public.mark_read(p_conversation uuid, p_up_to timestamptz default null, p_chapter uuid default null)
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
  v_joined timestamptz;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  if exists (select 1 from public.conversations c where c.id = p_conversation and c.kind = 'group') then
    if not public.group_member_active(p_conversation, v_uid) then
      raise exception 'message_conversation_unavailable' using errcode = 'check_violation';
    end if;

    if p_chapter is not null then
      if not public.group_chapter_of(p_conversation, p_chapter) then
        raise exception 'buddy_chapter_unavailable' using errcode = 'check_violation';
      end if;
      select m.joined_at into v_joined from public.chat_group_members m
       where m.conversation_id = p_conversation and m.member_id = v_uid;
      v_to := least(coalesce(p_up_to, v_now), v_now);
      select c.last_read_at into v_old from public.buddy_read_cursors c
       where c.chapter_id = p_chapter and c.member_id = v_uid
         for update;
      if v_old is not null and v_to <= v_old then
        return 0;
      end if;
      insert into public.buddy_read_cursors as c (chapter_id, member_id, last_read_at)
      values (p_chapter, v_uid, v_to)
      on conflict (chapter_id, member_id) do update set last_read_at = greatest(c.last_read_at, excluded.last_read_at);
      select count(*)::integer into v_count
        from public.group_messages_readable(p_conversation, null, null, coalesce(v_old, v_joined), p_chapter => p_chapter) r
       where r.created_at <= v_to
         and r.sender_id is distinct from v_uid;
      if v_count > 0 then
        perform realtime.send(
          jsonb_build_object('conversation_id', p_conversation, 'chapter_id', p_chapter, 'reader_id', v_uid,
                             'up_to', v_to, 'read_at', v_now),
          'chapter.message.read', public.member_topic(v_uid), true);
      end if;
      return v_count;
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
    -- Her other devices clear their unread count: message.read to her own topic, nobody else's (no receipts, D9), when she
    -- read something new (a cursor that only moved forward over nothing is no news).
    if v_count > 0 then
      perform realtime.send(
        jsonb_build_object('conversation_id', p_conversation, 'reader_id', v_uid, 'up_to', v_to, 'read_at', v_now),
        'message.read', public.member_topic(v_uid), true);
    end if;
    return v_count;
  end if;

  if p_chapter is not null then
    raise exception 'buddy_chapter_unavailable' using errcode = 'check_violation';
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

comment on function public.mark_read(uuid, timestamptz, uuid) is
  'Marks what she has seen up to p_up_to (default now): 1:1 the other member''s messages (read_at); a group her cursor on the '
  'chat (without chapter comments) or, with p_chapter, on that chapter''s thread (buddy_read_cursors). Returns how many it newly '
  'read. Raises not_signed_in, message_conversation_unavailable, buddy_chapter_unavailable.';

revoke all on function public.mark_read(uuid, timestamptz, uuid) from public, anon;
grant execute on function public.mark_read(uuid, timestamptz, uuid) to authenticated;

-- ------------------------------------------------------------------ sending

-- As in 20270504120000_message_book.sql, plus p_chapter and p_spoiler (the last two, so every caller stays as it is).
-- A chapter comment (D20): the chapter is one of a buddy read of this conversation that is not archived (finished is fine),
-- the kind is text, a photo, a KLIPY GIF or a „Stelle“ card (never voice, never a phone share, never a „Lese gerade“ card),
-- a reply stays inside its chapter, spoiler only on a chapter comment. The read and then the chapter row are locked for share
-- under the conversation's lock, so an archive, a division or a removal that commits first is seen, and one that comes later waits.
drop function public.post_message(uuid, text, text, uuid, text, text, integer, integer, text, integer, smallint[], uuid, jsonb);

create function public.post_message(
  p_conversation uuid, p_kind text, p_body text, p_client_id uuid,
  p_media_kind text default null, p_media_path text default null,
  p_media_width integer default null, p_media_height integer default null,
  p_media_url text default null,
  p_media_duration_ms integer default null, p_media_peaks smallint[] default null,
  p_reply_to uuid default null,
  p_book jsonb default null,
  p_chapter uuid default null,
  p_spoiler boolean default false)
returns public.messages
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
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
$$;

revoke all on function public.post_message(uuid, text, text, uuid, text, text, integer, integer, text, integer, smallint[], uuid, jsonb, uuid, boolean)
  from public, anon, authenticated;

-- As in 20270327120000_message_reply.sql, plus p_chapter and p_spoiler.
drop function public.send_message(uuid, text, uuid, uuid);

create function public.send_message(
  p_conversation uuid, p_body text, p_client_id uuid, p_reply_to uuid default null,
  p_chapter uuid default null, p_spoiler boolean default false)
returns public.messages
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_body text := btrim(coalesce(p_body, ''), E' \t\n\r');
begin
  if v_body = '' then
    raise exception 'message_empty' using errcode = 'check_violation';
  end if;
  if char_length(v_body) > 2000 then
    raise exception 'message_too_long' using errcode = 'check_violation';
  end if;
  return public.post_message(p_conversation, 'text', v_body, p_client_id, p_reply_to => p_reply_to,
                             p_chapter => p_chapter, p_spoiler => p_spoiler);
end;
$$;

revoke all on function public.send_message(uuid, text, uuid, uuid, uuid, boolean) from public, anon;
grant execute on function public.send_message(uuid, text, uuid, uuid, uuid, boolean) to authenticated;

-- As in 20270327120000_message_reply.sql, plus p_chapter and p_spoiler: in a chapter a photo only (an uploaded GIF is not
-- one of the three things D20 lets a thread carry; a GIF comes through send_gif).
drop function public.send_media(uuid, text, text, integer, integer, uuid, uuid);

create function public.send_media(
  p_conversation uuid, p_kind text, p_path text, p_width integer, p_height integer, p_client_id uuid,
  p_reply_to uuid default null, p_chapter uuid default null, p_spoiler boolean default false)
returns public.messages
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.messages;
  v_mime text;
  v_size bigint;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  -- A retry after a lost answer: the same row, before any other rule.
  select * into v_row from public.messages where sender_id = v_uid and client_id = p_client_id;
  if found then
    if v_row.conversation_id <> p_conversation or v_row.kind <> 'media' then
      raise exception 'message_client_id_reused' using errcode = 'unique_violation';
    end if;
    return v_row;
  end if;

  if p_kind is null or p_kind not in ('image', 'gif') then
    raise exception 'media_kind_unknown' using errcode = 'check_violation';
  end if;
  if p_chapter is not null and p_kind <> 'image' then
    raise exception 'message_chapter_kind' using errcode = 'check_violation';
  end if;
  if p_width is null or p_height is null or p_width not between 1 and 10000 or p_height not between 1 and 10000 then
    raise exception 'media_size_invalid' using errcode = 'check_violation';
  end if;
  -- In this conversation's folder, hers, and a name the bucket's rules make.
  if p_path is null
     or p_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|webp|gif)$'
     or public.chat_media_conversation(p_path) is distinct from p_conversation
     or split_part(p_path, '/', 2) <> v_uid::text then
    raise exception 'media_path_invalid' using errcode = 'check_violation';
  end if;

  select o.metadata ->> 'mimetype', coalesce((o.metadata ->> 'size')::bigint, 0) into v_mime, v_size
    from storage.objects o
   where o.bucket_id = 'chat-media' and o.name = p_path;
  if not found then
    raise exception 'media_missing' using errcode = 'check_violation';
  end if;
  if v_size > 2 * 1024 * 1024 then
    raise exception 'media_too_large' using errcode = 'check_violation';
  end if;
  if (p_kind = 'gif' and v_mime is distinct from 'image/gif')
     or (p_kind = 'image' and v_mime not in ('image/jpeg', 'image/webp')) then
    raise exception 'media_type_invalid' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.messages m where m.media_path = p_path) then
    raise exception 'media_path_invalid' using errcode = 'check_violation';
  end if;

  return public.post_message(p_conversation, 'media', '', p_client_id, p_kind, p_path, p_width, p_height,
                             p_reply_to => p_reply_to, p_chapter => p_chapter, p_spoiler => p_spoiler);
end;
$$;

revoke all on function public.send_media(uuid, text, text, integer, integer, uuid, uuid, uuid, boolean) from public, anon;
grant execute on function public.send_media(uuid, text, text, integer, integer, uuid, uuid, uuid, boolean) to authenticated;

-- As in 20270327120000_message_reply.sql, plus p_chapter and p_spoiler.
drop function public.send_gif(uuid, text, integer, integer, uuid, uuid);

create function public.send_gif(
  p_conversation uuid, p_url text, p_width integer, p_height integer, p_client_id uuid,
  p_reply_to uuid default null, p_chapter uuid default null, p_spoiler boolean default false)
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

  -- A retry after a lost answer: the same row, before any other rule.
  select * into v_row from public.messages where sender_id = v_uid and client_id = p_client_id;
  if found then
    if v_row.conversation_id <> p_conversation or v_row.kind <> 'media' then
      raise exception 'message_client_id_reused' using errcode = 'unique_violation';
    end if;
    return v_row;
  end if;

  if p_width is null or p_height is null or p_width not between 1 and 10000 or p_height not between 1 and 10000 then
    raise exception 'media_size_invalid' using errcode = 'check_violation';
  end if;
  if p_url is null
     or char_length(p_url) > 500
     or p_url !~ '^https://static[0-9]*\.klipy\.com/[A-Za-z0-9._~%/+=?&-]+$' then
    raise exception 'media_url_invalid' using errcode = 'check_violation';
  end if;

  return public.post_message(p_conversation, 'media', '', p_client_id, 'gif', null, p_width, p_height, p_url,
                             p_reply_to => p_reply_to, p_chapter => p_chapter, p_spoiler => p_spoiler);
end;
$$;

revoke all on function public.send_gif(uuid, text, integer, integer, uuid, uuid, uuid, boolean) from public, anon;
grant execute on function public.send_gif(uuid, text, integer, integer, uuid, uuid, uuid, boolean) to authenticated;

-- As in 20270327120000_message_reply.sql, plus p_chapter: a voice message is never a chapter comment (D20, „Sprachnachrichten
-- gehören in den Gruppenchat.“), so the parameter exists to be refused with that key.
drop function public.send_voice(uuid, text, integer, smallint[], uuid, uuid);

create function public.send_voice(
  p_conversation uuid, p_path text, p_duration_ms integer, p_peaks smallint[], p_client_id uuid,
  p_reply_to uuid default null, p_chapter uuid default null)
returns public.messages
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.messages;
  v_mime text;
  v_size bigint;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  -- A retry after a lost answer: the same row, before any other rule.
  select * into v_row from public.messages where sender_id = v_uid and client_id = p_client_id;
  if found then
    if v_row.conversation_id <> p_conversation or v_row.kind <> 'media' then
      raise exception 'message_client_id_reused' using errcode = 'unique_violation';
    end if;
    return v_row;
  end if;

  if p_chapter is not null then
    raise exception 'message_chapter_kind' using errcode = 'check_violation';
  end if;
  if p_duration_ms is null or p_duration_ms not between 1 and 120000 then
    raise exception 'media_duration_invalid' using errcode = 'check_violation';
  end if;
  if p_peaks is not null
     and (cardinality(p_peaks) not between 1 and 48 or 0 > any (p_peaks) or 100 < any (p_peaks)) then
    raise exception 'media_peaks_invalid' using errcode = 'check_violation';
  end if;
  -- In this conversation's folder, hers, and a name the bucket's rules make.
  if p_path is null
     or p_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(m4a|webm|ogg)$'
     or public.chat_media_conversation(p_path) is distinct from p_conversation
     or split_part(p_path, '/', 2) <> v_uid::text then
    raise exception 'media_path_invalid' using errcode = 'check_violation';
  end if;

  select o.metadata ->> 'mimetype', coalesce((o.metadata ->> 'size')::bigint, 0) into v_mime, v_size
    from storage.objects o
   where o.bucket_id = 'chat-media' and o.name = p_path;
  if not found then
    raise exception 'media_missing' using errcode = 'check_violation';
  end if;
  if v_size > 3 * 1024 * 1024 then
    raise exception 'media_too_large' using errcode = 'check_violation';
  end if;
  -- The real type, said by the extension and by the object alike.
  if v_mime is distinct from (case right(p_path, 4)
                                when '.m4a' then 'audio/mp4'
                                when 'webm' then 'audio/webm'
                                when '.ogg' then 'audio/ogg' end) then
    raise exception 'media_type_invalid' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.messages m where m.media_path = p_path) then
    raise exception 'media_path_invalid' using errcode = 'check_violation';
  end if;

  return public.post_message(p_conversation, 'media', '', p_client_id, 'voice', p_path, null, null, null,
                             p_duration_ms, p_peaks, p_reply_to => p_reply_to);
end;
$$;

revoke all on function public.send_voice(uuid, text, integer, smallint[], uuid, uuid, uuid) from public, anon;
grant execute on function public.send_voice(uuid, text, integer, smallint[], uuid, uuid, uuid) to authenticated;

-- A card may carry `chapter_id`: the chapter of a buddy read it points at (a card in the group chat, G11). The same shape check
-- as before, and the one more key: a uuid. Whether that chapter is a chapter of this group's buddy read of the same book is
-- send_book's rule.
do $$
declare
  v_def text := pg_get_functiondef('public.message_book_valid(jsonb)'::regprocedure);
  v_new text;
begin
  v_new := replace(v_def, '''quote'', ''quote_page'')) then', '''quote'', ''quote_page'', ''chapter_id'')) then');
  if v_new = v_def then
    raise exception 'message_book_valid: the list of keys was not found';
  end if;
  v_def := v_new;
  v_new := replace(v_def, $a$  return true;
end;$a$,
    $b$  -- a chapter of a buddy read it points at (any status)
  if coalesce(jsonb_typeof(b -> 'chapter_id'), 'null') <> 'null'
     and (jsonb_typeof(b -> 'chapter_id') <> 'string'
          or b ->> 'chapter_id' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
    return false;
  end if;

  return true;
end;$b$);
  if v_new = v_def then
    raise exception 'message_book_valid: the end of the body was not found';
  end if;
  execute v_new;
end;
$$;

-- As in 20270504120000_message_book.sql, plus p_chapter and p_spoiler (a „Stelle“ into a chapter's thread), and the pointer: a
-- card in the group chat that carries `chapter_id` must point at a chapter of a buddy read of this group with the same book
-- (the ISBN, or the title and author). A card into a thread has its chapter on the message, so its payload points nowhere else.
drop function public.send_book(uuid, jsonb, text, uuid, uuid);

create function public.send_book(
  p_conversation uuid, p_book jsonb, p_body text, p_client_id uuid, p_reply_to uuid default null,
  p_chapter uuid default null, p_spoiler boolean default false)
returns public.messages
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.messages;
  v_book jsonb;
  v_body text := btrim(coalesce(p_body, ''), E' \t\n\r');
  v_key text;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  -- A retry after a lost answer: the same row, before any other rule.
  select * into v_row from public.messages where sender_id = v_uid and client_id = p_client_id;
  if found then
    if v_row.conversation_id <> p_conversation or v_row.kind <> 'book' then
      raise exception 'message_client_id_reused' using errcode = 'unique_violation';
    end if;
    return v_row;
  end if;

  if char_length(v_body) > 2000 then
    raise exception 'message_too_long' using errcode = 'check_violation';
  end if;
  if p_book is null or jsonb_typeof(p_book) <> 'object' then
    raise exception 'message_book_invalid' using errcode = 'check_violation';
  end if;

  v_book := jsonb_strip_nulls(p_book);
  foreach v_key in array array['title', 'author', 'verdict', 'quote'] loop
    if jsonb_typeof(v_book -> v_key) = 'string' then
      v_book := jsonb_set(v_book, array[v_key], to_jsonb(btrim(v_book ->> v_key, E' \t\n\r')));
    end if;
  end loop;
  -- an empty author or verdict is none
  foreach v_key in array array['author', 'verdict'] loop
    if v_book ->> v_key = '' then
      v_book := v_book - v_key;
    end if;
  end loop;
  -- the ISBN as the Feed keeps it: digits and X only (the search may send it with hyphens)
  if jsonb_typeof(v_book -> 'isbn') = 'string' then
    v_key := regexp_replace(v_book ->> 'isbn', '[^0-9Xx]', '', 'g');
    v_book := case when v_key = '' then v_book - 'isbn' else jsonb_set(v_book, '{isbn}', to_jsonb(v_key)) end;
  end if;
  if not public.message_book_valid(v_book) then
    raise exception 'message_book_invalid' using errcode = 'check_violation';
  end if;

  if p_chapter is not null then
    -- The chapter is on the message; the payload points nowhere else.
    if v_book ? 'chapter_id' then
      raise exception 'message_book_invalid' using errcode = 'check_violation';
    end if;
  elsif v_book ? 'chapter_id' then
    if not exists (select 1 from public.buddy_read_chapters c
                     join public.buddy_reads b on b.id = c.buddy_read_id
                    where c.id = (v_book ->> 'chapter_id')::uuid
                      and b.conversation_id = p_conversation
                      and ((b.book_isbn is not null and b.book_isbn = v_book ->> 'isbn')
                           or (lower(btrim(b.book_title)) = lower(btrim(v_book ->> 'title'))
                               and lower(btrim(coalesce(b.book_author, ''))) = lower(btrim(coalesce(v_book ->> 'author', '')))))) then
      raise exception 'message_book_chapter_invalid' using errcode = 'check_violation';
    end if;
  end if;

  return public.post_message(p_conversation, 'book', v_body, p_client_id, p_reply_to => p_reply_to, p_book => v_book,
                             p_chapter => p_chapter, p_spoiler => p_spoiler);
end;
$$;

comment on function public.send_book(uuid, jsonb, text, uuid, uuid, uuid, boolean) is
  'The caller posts a book card into a conversation she may write into (1:1 or a group she is in): p_book {status: reading | '
  'finished | quote, title, author?, cover?, isbn?, progress_page?, page_count?, rating?, verdict?, quote?, quote_page?, '
  'chapter_id?} (message_book_valid), p_body her optional words (≤ 2000), p_reply_to the message it answers or null. With '
  'p_chapter a „Stelle“ (quote) into that chapter''s thread, p_spoiler veiled; chapter_id in the payload (the group chat only) '
  'points a card at a chapter of a buddy read of this group with the same book. Idempotent on p_client_id like every message; '
  'the same rate limit. Raises message_book_invalid, message_book_chapter_invalid, message_too_long, message_chapter_unavailable, '
  'message_chapter_kind, buddy_read_archived, message_conversation_unavailable, message_reply_unavailable, '
  'message_rate_limited, message_client_id_required, message_client_id_reused, not_signed_in.';

revoke all on function public.send_book(uuid, jsonb, text, uuid, uuid, uuid, boolean) from public, anon;
grant execute on function public.send_book(uuid, jsonb, text, uuid, uuid, uuid, boolean) to authenticated;

-- ------------------------------------------------------------------ helpers

-- buddy_read.changed {buddy_read_id, conversation_id} to every active member's own topic (a handful of small events a day per
-- read: chapters, status or somebody's marker changed; the payload says nobody's name, so no block filter). Internal.
create function public.buddy_read_changed(p_buddy_read uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_conversation uuid;
  v_member uuid;
begin
  select b.conversation_id into v_conversation from public.buddy_reads b where b.id = p_buddy_read;
  if v_conversation is null then
    return;
  end if;
  for v_member in select r from public.group_recipients(v_conversation, array[]::uuid[]) r loop
    perform realtime.send(jsonb_build_object('buddy_read_id', p_buddy_read, 'conversation_id', v_conversation),
                          'buddy_read.changed', public.member_topic(v_member), true);
  end loop;
end;
$$;

revoke all on function public.buddy_read_changed(uuid) from public, anon, authenticated;

-- The book of a buddy read as the functions take it: {title, author?, cover?, isbn?}, trimmed, an empty author none, the ISBN
-- as the Feed keeps it, and feed_book_posts' limits (message_book_valid says them). Internal.
create function public.buddy_book_clean(p_book jsonb)
returns jsonb
language plpgsql
set search_path = public, pg_catalog
as $$
declare
  v_book jsonb;
  v_key text;
begin
  if p_book is null or jsonb_typeof(p_book) <> 'object'
     or (p_book - 'title' - 'author' - 'cover' - 'isbn') <> '{}'::jsonb then
    raise exception 'buddy_read_book_invalid' using errcode = 'check_violation';
  end if;
  v_book := jsonb_strip_nulls(p_book);
  foreach v_key in array array['title', 'author'] loop
    if jsonb_typeof(v_book -> v_key) = 'string' then
      v_book := jsonb_set(v_book, array[v_key], to_jsonb(btrim(v_book ->> v_key, E' \t\n\r')));
    end if;
  end loop;
  if v_book ->> 'author' = '' then
    v_book := v_book - 'author';
  end if;
  if jsonb_typeof(v_book -> 'isbn') = 'string' then
    v_key := regexp_replace(v_book ->> 'isbn', '[^0-9Xx]', '', 'g');
    v_book := case when v_key = '' then v_book - 'isbn' else jsonb_set(v_book, '{isbn}', to_jsonb(v_key)) end;
  end if;
  if not public.message_book_valid(v_book || '{"status": "reading"}'::jsonb) then
    raise exception 'buddy_read_book_invalid' using errcode = 'check_violation';
  end if;
  return v_book;
end;
$$;

revoke all on function public.buddy_book_clean(jsonb) from public, anon, authenticated;

-- The admin's gate of every buddy-read change (D21): the read exists and she is an active member of its group (else
-- buddy_read_unavailable, nothing about the group is told), she is an admin (else group_not_admin: „Das dürfen nur Admins.“).
-- Takes the group's lock, then the read's row for update, so changes to one read go one after the other. Internal.
create function public.buddy_read_manage(p_buddy_read uuid)
returns public.buddy_reads
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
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
$$;

revoke all on function public.buddy_read_manage(uuid) from public, anon, authenticated;

-- „Kapitel 7, Effi Briest“ / „Das ganze Buch, Effi Briest“: what a report's excerpt says about where a comment was (D7). Null for
-- no chapter. Internal.
create function public.chapter_label(p_chapter uuid)
returns text
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select case when c.kind = 'end' then 'Das ganze Buch' else 'Kapitel ' || c.position end || ', ' || b.book_title
    from public.buddy_read_chapters c
    join public.buddy_reads b on b.id = c.buddy_read_id
   where c.id = p_chapter;
$$;

revoke all on function public.chapter_label(uuid) from public, anon, authenticated;

-- The line „Lena hat einen Buddy-Read gestartet: Emma.“: stamped after the conversation's newest message under its lock, like
-- group_system_line, and naming the read (messages.buddy_read_id). Internal.
create function public.buddy_read_started_line(p_conversation uuid, p_actor uuid, p_buddy_read uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('message_conversation:' || p_conversation::text, 0));
  insert into public.messages (conversation_id, sender_id, kind, body, actor_id, buddy_read_id, created_at)
  values (p_conversation, null, 'system', 'buddy_read_started', p_actor, p_buddy_read,
          greatest(clock_timestamp(),
                   (select max(m.created_at) + interval '1 microsecond'
                      from public.messages m where m.conversation_id = p_conversation)));
end;
$$;

revoke all on function public.buddy_read_started_line(uuid, uuid, uuid) from public, anon, authenticated;

-- ------------------------------------------------------------------ the first buddy read of a call's group

-- The seam of 20270508120000_chat_groups_from_call.sql: the call's buddy read, made with the group (the call's book, no chapters
-- yet, the call's author as its creator). Once per call (buddy_reads.source_post_id is unique). Internal.
create or replace function public.group_first_buddy_read(p_conversation uuid, p_post uuid)
returns void
language sql
security definer
set search_path = public, pg_catalog
as $$
  insert into public.buddy_reads (conversation_id, source_post_id, book_title, book_author, book_cover, book_isbn, created_by)
  select p_conversation, b.post_id, b.book_title, b.book_author, b.book_cover, b.book_isbn, g.created_by
    from public.feed_book_posts b
    join public.chat_groups g on g.conversation_id = p_conversation
   where b.post_id = p_post
  on conflict (source_post_id) do nothing;
$$;

-- The groups made from a call before this file get their buddy read (from the group's book snapshot and its call, which may be
-- gone: the read goes on). A group by hand has no book and none; a group that has a read already keeps it. Idempotent: it runs
-- once below, and a test runs it again. Internal.
create function public.buddy_reads_backfill()
returns integer
language sql
security definer
set search_path = public, pg_catalog
as $$
  with made as (
    insert into public.buddy_reads (conversation_id, source_post_id, book_title, book_author, book_cover, book_isbn,
                                    created_by, created_at)
    select g.conversation_id, g.source_post_id, g.book ->> 'title', g.book ->> 'author', g.book ->> 'cover', g.book ->> 'isbn',
           g.created_by, g.created_at
      from public.chat_groups g
     where g.book is not null
       and not exists (select 1 from public.buddy_reads b where b.conversation_id = g.conversation_id)
    on conflict (source_post_id) do nothing
    returning 1)
  select count(*)::integer from made;
$$;

revoke all on function public.buddy_reads_backfill() from public, anon, authenticated;

select public.buddy_reads_backfill();

-- ------------------------------------------------------------------ admins: start, divide, edit, finish, archive

-- A buddy read by hand (D21: an admin; the book from the book search, then the chapters): at most three active per group, the
-- line „Lena hat einen Buddy-Read gestartet: Emma.“ in the chat. p_book {title, author?, cover?, isbn?}. Idempotent on p_client_id.
create function public.create_buddy_read(p_conversation uuid, p_book jsonb, p_client_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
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
$$;

comment on function public.create_buddy_read(uuid, jsonb, uuid) is
  'An admin starts a buddy read in her group (D21): p_book {title, author?, cover?, isbn?} (feed_book_posts'' limits), at most '
  'three active, the line buddy_read_started in the chat; idempotent on p_client_id. Returns its id. Raises not_signed_in, '
  'buddy_read_client_id_required, buddy_read_client_id_reused, group_unavailable, group_not_admin, buddy_read_book_invalid, '
  'buddy_read_limit.';

revoke all on function public.create_buddy_read(uuid, jsonb, uuid) from public, anon;
grant execute on function public.create_buddy_read(uuid, jsonb, uuid) to authenticated;

-- Divides a buddy read into chapters (D18), in one go: p_from 'count' (p_count 1–100 chapters, p_per 1–5 together: „Kapitel 1–2“)
-- or 'pages' (p_page_count the book's pages, p_per pages a part, 50 by default: „Kapitel 1“ with its pages). „Das ganze
-- Buch“ is added last. Admins only; only while no chapter has comments (then renaming and adding at the end remain); the
-- markers beyond the new last chapter move back to it. Returns the number of chapters without „Das ganze Buch“.
create function public.set_buddy_chapters(
  p_buddy_read uuid, p_from text, p_count integer default null, p_per integer default null, p_page_count integer default null)
returns integer
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_read public.buddy_reads;
  v_per integer;
  v_n integer;
  v_i integer;
  v_a integer;
  v_b integer;
begin
  v_read := public.buddy_read_manage(p_buddy_read);
  if v_read.status = 'archived' then
    raise exception 'buddy_read_archived' using errcode = 'check_violation';
  end if;
  if p_from is null or p_from not in ('count', 'pages') then
    raise exception 'buddy_chapters_invalid' using errcode = 'check_violation';
  end if;

  if p_from = 'count' then
    v_per := coalesce(p_per, 1);
    if p_count is null or p_count not between 1 and 100 or v_per not between 1 and 5 then
      raise exception 'buddy_chapters_invalid' using errcode = 'check_violation';
    end if;
    v_n := ceil(p_count::numeric / v_per)::integer;
  else
    v_per := coalesce(p_per, 50);
    if p_page_count is null or p_page_count not between 1 and 10000 or v_per not between 1 and 10000 then
      raise exception 'buddy_chapters_invalid' using errcode = 'check_violation';
    end if;
    v_n := ceil(p_page_count::numeric / v_per)::integer;
    if v_n > 100 then
      raise exception 'buddy_chapters_invalid' using errcode = 'check_violation';
    end if;
  end if;

  -- The division changes only while nobody has written in a chapter (the read's row is locked: a comment is posted under a
  -- share lock on it, so none slips in between this look and the delete).
  if exists (select 1 from public.messages m
               join public.buddy_read_chapters c on c.id = m.chapter_id
              where c.buddy_read_id = p_buddy_read) then
    raise exception 'buddy_chapters_locked' using errcode = 'check_violation';
  end if;

  delete from public.buddy_read_chapters c where c.buddy_read_id = p_buddy_read;
  for v_i in 1..v_n loop
    if p_from = 'count' then
      v_a := (v_i - 1) * v_per + 1;
      v_b := least(v_i * v_per, p_count);
      insert into public.buddy_read_chapters (buddy_read_id, position, kind, title)
      values (p_buddy_read, v_i, 'chapter',
              case when v_a = v_b then 'Kapitel ' || v_a else 'Kapitel ' || v_a || '–' || v_b end);
    else
      insert into public.buddy_read_chapters (buddy_read_id, position, kind, title, start_page, end_page)
      values (p_buddy_read, v_i, 'chapter', 'Kapitel ' || v_i,
              (v_i - 1) * v_per + 1, least(v_i * v_per, p_page_count));
    end if;
  end loop;
  insert into public.buddy_read_chapters (buddy_read_id, position, kind, title)
  values (p_buddy_read, v_n + 1, 'end', 'Das ganze Buch');

  update public.buddy_reads b set chapters_from = p_from where b.id = p_buddy_read;
  update public.buddy_read_marks k set read_through = v_n, updated_at = now()
   where k.buddy_read_id = p_buddy_read and k.read_through > v_n;
  perform public.buddy_read_changed(p_buddy_read);
  return v_n;
end;
$$;

comment on function public.set_buddy_chapters(uuid, text, integer, integer, integer) is
  'An admin divides a buddy read (D18, D21): p_from count (p_count chapters, 1–100, p_per 1–5 together) or pages (p_page_count, p_per '
  'pages a part, 50 by default, at most 100 parts); „Das ganze Buch“ always last. Only while no chapter has comments. Returns '
  'the number of chapters. Raises buddy_read_unavailable, group_not_admin, buddy_read_archived, buddy_chapters_invalid, '
  'buddy_chapters_locked.';

revoke all on function public.set_buddy_chapters(uuid, text, integer, integer, integer) from public, anon;
grant execute on function public.set_buddy_chapters(uuid, text, integer, integer, integer) to authenticated;

-- A chapter's title, free (admins only; also „Das ganze Buch“).
create function public.rename_buddy_chapter(p_chapter uuid, p_title text)
returns text
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_read_id uuid;
  v_read public.buddy_reads;
  v_title text := btrim(coalesce(p_title, ''), E' \t\n\r');
begin
  select c.buddy_read_id into v_read_id from public.buddy_read_chapters c where c.id = p_chapter;
  if v_read_id is null then
    raise exception 'buddy_chapter_unavailable' using errcode = 'check_violation';
  end if;
  v_read := public.buddy_read_manage(v_read_id);
  if v_read.status = 'archived' then
    raise exception 'buddy_read_archived' using errcode = 'check_violation';
  end if;
  if char_length(v_title) not between 1 and 120 then
    raise exception 'buddy_chapters_invalid' using errcode = 'check_violation';
  end if;
  update public.buddy_read_chapters c set title = v_title where c.id = p_chapter and c.title is distinct from v_title;
  if found then
    perform public.buddy_read_changed(v_read_id);
  end if;
  return v_title;
end;
$$;

comment on function public.rename_buddy_chapter(uuid, text) is
  'An admin renames a chapter (1–120, trimmed): free, also with comments. Raises buddy_chapter_unavailable, '
  'buddy_read_unavailable, group_not_admin, buddy_read_archived, buddy_chapters_invalid.';

revoke all on function public.rename_buddy_chapter(uuid, text) from public, anon;
grant execute on function public.rename_buddy_chapter(uuid, text) to authenticated;

-- Adds a chapter at the end, before „Das ganze Buch“ (admins only; allowed with comments). On a read not divided yet it makes
-- chapter 1 and „Das ganze Buch“. p_title null: „Kapitel n“. Returns the chapter's id.
create function public.add_buddy_chapter(p_buddy_read uuid, p_title text default null)
returns uuid
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_read public.buddy_reads;
  v_n integer;
  v_title text;
  v_id uuid;
begin
  v_read := public.buddy_read_manage(p_buddy_read);
  if v_read.status = 'archived' then
    raise exception 'buddy_read_archived' using errcode = 'check_violation';
  end if;
  select count(*)::integer into v_n from public.buddy_read_chapters c where c.buddy_read_id = p_buddy_read and c.kind = 'chapter';
  if v_n >= 100 then
    raise exception 'buddy_chapters_invalid' using errcode = 'check_violation';
  end if;
  v_title := coalesce(nullif(btrim(coalesce(p_title, ''), E' \t\n\r'), ''), 'Kapitel ' || (v_n + 1));
  if char_length(v_title) > 120 then
    raise exception 'buddy_chapters_invalid' using errcode = 'check_violation';
  end if;

  if exists (select 1 from public.buddy_read_chapters c where c.buddy_read_id = p_buddy_read and c.kind = 'end') then
    update public.buddy_read_chapters c set position = v_n + 2 where c.buddy_read_id = p_buddy_read and c.kind = 'end';
  else
    insert into public.buddy_read_chapters (buddy_read_id, position, kind, title)
    values (p_buddy_read, v_n + 2, 'end', 'Das ganze Buch');
  end if;
  insert into public.buddy_read_chapters (buddy_read_id, position, kind, title)
  values (p_buddy_read, v_n + 1, 'chapter', v_title)
  returning id into v_id;
  update public.buddy_reads b set chapters_from = coalesce(b.chapters_from, 'count') where b.id = p_buddy_read;
  perform public.buddy_read_changed(p_buddy_read);
  return v_id;
end;
$$;

comment on function public.add_buddy_chapter(uuid, text) is
  'An admin adds a chapter at the end of a buddy read (before „Das ganze Buch“; allowed while chapters have comments, at most '
  '100). Returns its id. Raises buddy_read_unavailable, group_not_admin, buddy_read_archived, buddy_chapters_invalid.';

revoke all on function public.add_buddy_chapter(uuid, text) from public, anon;
grant execute on function public.add_buddy_chapter(uuid, text) to authenticated;

-- Removes an empty chapter (admins only): the ones after it move up, a marker at or beyond it moves back one. A chapter with
-- comments cannot go (its thread would vanish), nor can „Das ganze Buch“. The chapter's row is locked first, a comment is
-- posted under a share lock on it, so none slips in between the look and the delete.
create function public.remove_buddy_chapter(p_chapter uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_ch public.buddy_read_chapters;
  v_read public.buddy_reads;
begin
  select c.* into v_ch from public.buddy_read_chapters c where c.id = p_chapter;
  if not found then
    raise exception 'buddy_chapter_unavailable' using errcode = 'check_violation';
  end if;
  v_read := public.buddy_read_manage(v_ch.buddy_read_id);
  if v_read.status = 'archived' then
    raise exception 'buddy_read_archived' using errcode = 'check_violation';
  end if;
  select c.* into v_ch from public.buddy_read_chapters c where c.id = p_chapter for update;
  if not found then
    raise exception 'buddy_chapter_unavailable' using errcode = 'check_violation';
  end if;
  if v_ch.kind = 'end' then
    raise exception 'buddy_chapters_invalid' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.messages m where m.chapter_id = p_chapter) then
    raise exception 'buddy_chapter_has_comments' using errcode = 'check_violation';
  end if;

  delete from public.buddy_read_chapters c where c.id = p_chapter;
  update public.buddy_read_chapters c set position = c.position - 1
   where c.buddy_read_id = v_ch.buddy_read_id and c.position > v_ch.position;
  update public.buddy_read_marks k set read_through = k.read_through - 1, updated_at = now()
   where k.buddy_read_id = v_ch.buddy_read_id and k.read_through >= v_ch.position;
  perform public.buddy_read_changed(v_ch.buddy_read_id);
end;
$$;

comment on function public.remove_buddy_chapter(uuid) is
  'An admin removes an empty chapter of a buddy read: the later ones move up, markers at or beyond it move back one. Not one with '
  'comments, not „Das ganze Buch“. Raises buddy_chapter_unavailable, buddy_read_unavailable, group_not_admin, '
  'buddy_read_archived, buddy_chapters_invalid, buddy_chapter_has_comments.';

revoke all on function public.remove_buddy_chapter(uuid) from public, anon;
grant execute on function public.remove_buddy_chapter(uuid) to authenticated;

-- Finish (threads stay writable), archive (read-only, under „Frühere Buddy-Reads“) and take either back: admins only (D21). The
-- same status again says nothing. A reopened read is one of the group's three active.
create function public.finish_buddy_read(p_buddy_read uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_read public.buddy_reads;
begin
  v_read := public.buddy_read_manage(p_buddy_read);
  if v_read.status = 'active' then
    update public.buddy_reads b set status = 'finished', finished_at = now() where b.id = p_buddy_read;
    perform public.buddy_read_changed(p_buddy_read);
  elsif v_read.status = 'archived' then
    raise exception 'buddy_read_archived' using errcode = 'check_violation';
  end if;
end;
$$;

create function public.archive_buddy_read(p_buddy_read uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_read public.buddy_reads;
begin
  v_read := public.buddy_read_manage(p_buddy_read);
  if v_read.status <> 'archived' then
    update public.buddy_reads b
       set status = 'archived', archived_at = now(), finished_at = coalesce(b.finished_at, now())
     where b.id = p_buddy_read;
    perform public.buddy_read_changed(p_buddy_read);
  end if;
end;
$$;

create function public.reopen_buddy_read(p_buddy_read uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_read public.buddy_reads;
begin
  v_read := public.buddy_read_manage(p_buddy_read);
  if v_read.status <> 'active' then
    if (select count(*) from public.buddy_reads b
         where b.conversation_id = v_read.conversation_id and b.status = 'active') >= 3 then
      raise exception 'buddy_read_limit' using errcode = 'check_violation';
    end if;
    update public.buddy_reads b set status = 'active', finished_at = null, archived_at = null where b.id = p_buddy_read;
    perform public.buddy_read_changed(p_buddy_read);
  end if;
end;
$$;

comment on function public.finish_buddy_read(uuid) is
  'An admin finishes an active buddy read (D21): it goes under „Abgeschlossen“, its threads stay writable. Raises '
  'buddy_read_unavailable, group_not_admin, buddy_read_archived.';
comment on function public.archive_buddy_read(uuid) is
  'An admin archives a buddy read (D21): read-only, under „Frühere Buddy-Reads“. Raises buddy_read_unavailable, group_not_admin.';
comment on function public.reopen_buddy_read(uuid) is
  'An admin takes a finish or an archive back (D21): the read is active again, one of at most three. Raises buddy_read_unavailable, '
  'group_not_admin, buddy_read_limit.';

revoke all on function public.finish_buddy_read(uuid) from public, anon;
revoke all on function public.archive_buddy_read(uuid) from public, anon;
revoke all on function public.reopen_buddy_read(uuid) from public, anon;
grant execute on function public.finish_buddy_read(uuid) to authenticated;
grant execute on function public.archive_buddy_read(uuid) to authenticated;
grant execute on function public.reopen_buddy_read(uuid) to authenticated;

-- ------------------------------------------------------------------ her marker, the screen, the pill

-- „Bis Kapitel n gelesen“ (D19): her own row, 0 (not started) … the last chapter (not „Das ganze Buch“). Optional, and nothing
-- else is recorded. A finished read takes it, an archived one does not.
create function public.set_buddy_mark(p_buddy_read uuid, p_read_through integer)
returns integer
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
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
$$;

comment on function public.set_buddy_mark(uuid, integer) is
  'Her marker „Bis Kapitel n gelesen“ (D19): her own row only, 0 (not started) … the last chapter. Raises not_signed_in, '
  'buddy_read_unavailable, buddy_read_archived, buddy_mark_invalid.';

revoke all on function public.set_buddy_mark(uuid, integer) from public, anon;
grant execute on function public.set_buddy_mark(uuid, integer) to authenticated;

-- The buddy read's screen: the book, the status, the call (if she may read the post), the chapters [{id, position, kind, title,
-- pages {start, end}, count, unread}] (count: the comments she may see, a blocked member's not among them; unread: after her
-- cursor in that thread, not hers), the markers [{id, name, avatar_path, updated_at, read_through}] of the members she may see
-- (D6), hers, and can_manage (an admin). The veil is the app's (D19): every member gets every count.
create function public.buddy_read(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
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
  select * into v_me from public.chat_group_members m
   where m.conversation_id = v_read.conversation_id and m.member_id = v_uid;

  with seen as materialized (
    select v as id from public.group_visible_members(v_read.conversation_id) v
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', c.id, 'position', c.position, 'kind', c.kind, 'title', c.title,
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
$$;

comment on function public.buddy_read(uuid) is
  'The screen of one buddy read: {id, conversation_id, status, book, source_post_id (if she may read the call), chapters_from, '
  'created_at, finished_at, archived_at, chapters [{id, position, kind, title, pages, count, unread}], marks [{id, name, '
  'avatar_path, updated_at, read_through}] (members she may see), read_through (hers), can_manage}. Raises not_signed_in, '
  'buddy_read_unavailable.';

revoke all on function public.buddy_read(uuid) from public, anon;
grant execute on function public.buddy_read(uuid) to authenticated;

-- The group's buddy reads, for the pill and the group info: [{id, status, book, source_post_id, chapter_count, read_through
-- (hers), unread (the new comments over her open chapters: up to her marker, and „Das ganze Buch“ once she is through; none
-- in an archived read), created_at, finished_at, archived_at}], active first, then finished, then archived.
create function public.group_buddy_reads(p_conversation uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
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
$$;

comment on function public.group_buddy_reads(uuid) is
  'The buddy reads of a group she is in: [{id, status, book, source_post_id, chapter_count, read_through (hers), unread (new '
  'comments over her open chapters), created_at, finished_at, archived_at}], active first, then finished, then archived. '
  'Raises not_signed_in, group_unavailable.';

revoke all on function public.group_buddy_reads(uuid) from public, anon;
grant execute on function public.group_buddy_reads(uuid) to authenticated;

-- ------------------------------------------------------------------ push: answers to her comment

-- The switch „Antworten in Buddy-Reads“ in her settings (as 20270506120000_chat_groups_push.sql has them, plus buddy_replies).
drop function public.get_notification_prefs();

create function public.get_notification_prefs()
returns table (
  requests boolean, messages boolean, accepts boolean,
  feed_comments boolean, feed_replies boolean, feed_reactions boolean,
  feed_poll_ended boolean, feed_pinned boolean, feed_friend_posts boolean,
  orga_mail boolean, groups boolean, buddy_replies boolean,
  updated_at timestamptz)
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
  return query
    select coalesce(n.requests, true), coalesce(n.messages, true), coalesce(n.accepts, true),
           coalesce(n.feed_comments, true), coalesce(n.feed_replies, true), coalesce(n.feed_reactions, false),
           coalesce(n.feed_poll_ended, true), coalesce(n.feed_pinned, true), coalesce(n.feed_friend_posts, false),
           coalesce(n.orga_mail, true), coalesce(n.groups, true), coalesce(n.buddy_replies, true),
           n.updated_at
      from (select 1) as one
      left join public.notification_prefs n on n.profile_id = v_uid;
end;
$$;

comment on function public.get_notification_prefs() is
  'The caller''s notification settings: requests, messages, accepts, the Feed''s feed_comments, feed_replies, '
  'feed_reactions, feed_poll_ended, feed_pinned, feed_friend_posts (true unless she turned it off; reactions and '
  'friends'' posts are off until she turns them on), orga_mail (an admin''s push for trouble with the sign-in mail; on), '
  'groups („Nachrichten in Gruppen“; on) and buddy_replies („Antworten in Buddy-Reads“; on), updated_at (null while she '
  'never changed anything). Always one row. Raises not_signed_in.';

revoke all on function public.get_notification_prefs() from public, anon;
grant execute on function public.get_notification_prefs() to authenticated;

drop function public.set_notification_prefs(boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean);

create function public.set_notification_prefs(
  p_requests boolean default null,
  p_messages boolean default null,
  p_accepts  boolean default null,
  p_feed_comments boolean default null,
  p_feed_replies boolean default null,
  p_feed_reactions boolean default null,
  p_feed_poll_ended boolean default null,
  p_feed_pinned boolean default null,
  p_feed_friend_posts boolean default null,
  p_orga_mail boolean default null,
  p_groups boolean default null,
  p_buddy_replies boolean default null)
returns table (
  requests boolean, messages boolean, accepts boolean,
  feed_comments boolean, feed_replies boolean, feed_reactions boolean,
  feed_poll_ended boolean, feed_pinned boolean, feed_friend_posts boolean,
  orga_mail boolean, groups boolean, buddy_replies boolean,
  updated_at timestamptz)
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  -- Null leaves a switch as it is, so one toggle sends one value.
  insert into public.notification_prefs as n
    (profile_id, requests, messages, accepts,
     feed_comments, feed_replies, feed_reactions, feed_poll_ended, feed_pinned, feed_friend_posts, orga_mail, groups,
     buddy_replies)
  values (v_uid, coalesce(p_requests, true), coalesce(p_messages, true), coalesce(p_accepts, true),
          coalesce(p_feed_comments, true), coalesce(p_feed_replies, true), coalesce(p_feed_reactions, false),
          coalesce(p_feed_poll_ended, true), coalesce(p_feed_pinned, true), coalesce(p_feed_friend_posts, false),
          coalesce(p_orga_mail, true), coalesce(p_groups, true), coalesce(p_buddy_replies, true))
  on conflict (profile_id) do update
    set requests          = coalesce(p_requests, n.requests),
        messages          = coalesce(p_messages, n.messages),
        accepts           = coalesce(p_accepts, n.accepts),
        feed_comments     = coalesce(p_feed_comments, n.feed_comments),
        feed_replies      = coalesce(p_feed_replies, n.feed_replies),
        feed_reactions    = coalesce(p_feed_reactions, n.feed_reactions),
        feed_poll_ended   = coalesce(p_feed_poll_ended, n.feed_poll_ended),
        feed_pinned       = coalesce(p_feed_pinned, n.feed_pinned),
        feed_friend_posts = coalesce(p_feed_friend_posts, n.feed_friend_posts),
        orga_mail         = coalesce(p_orga_mail, n.orga_mail),
        groups            = coalesce(p_groups, n.groups),
        buddy_replies     = coalesce(p_buddy_replies, n.buddy_replies),
        updated_at        = now();

  return query select * from public.get_notification_prefs();
end;
$$;

comment on function public.set_notification_prefs(boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean) is
  'Changes the caller''s notification settings; a null argument leaves that switch as it is. Returns the '
  'settings as they are now (like get_notification_prefs). Raises not_signed_in.';

revoke all on function public.set_notification_prefs(boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean) from public, anon;
grant execute on function public.set_notification_prefs(boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean) to authenticated;

-- A chapter_reply is wanted by the writer of the comment that was answered when she is an active member, the switch is on,
-- the group is not muted, nobody is blocked or banned or hidden between her and the answerer (as every group push).
do $$
declare
  v_def text := pg_get_functiondef('public.push_wanted(uuid, uuid, text, uuid, uuid)'::regprocedure);
  v_new text;
begin
  v_new := replace(v_def, $a$when p_kind in ('group_message', 'group_added', 'group_invite') then$a$,
    $b$when p_kind = 'chapter_reply' then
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
           when p_kind in ('group_message', 'group_added', 'group_invite') then$b$);
  if v_new = v_def then
    raise exception 'push_wanted: the group branch was not found';
  end if;
  execute v_new;
end;
$$;

-- What the Edge Function needs for the title and the tap: the chapter the answer was written in (the event's message).
do $$
declare
  v_def text := pg_get_functiondef('public.push_delivery(uuid)'::regprocedure);
  v_new text;
begin
  v_new := replace(v_def, $a$'actor_first_name',$a$,
    $b$'chapter', (select jsonb_build_object('buddy_read_id', c.buddy_read_id, 'position', c.position, 'kind', c.kind,
                                             'book_title', b.book_title)
                     from public.messages m
                     join public.buddy_read_chapters c on c.id = m.chapter_id
                     join public.buddy_reads b on b.id = c.buddy_read_id
                    where m.id = e.message_id and e.kind = 'chapter_reply'),
           'actor_first_name',$b$);
  if v_new = v_def then
    raise exception 'push_delivery: actor_first_name was not found';
  end if;
  execute v_new;
end;
$$;

-- As in 20270507120000_group_message_reports.sql (G8), plus the thread: no group_message push for a chapter comment (D22: counts
-- neither in Friends nor on the tab, no push per comment), and one chapter_reply for the writer of the comment it answers.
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
      if new.chapter_id is not null then
        if new.reply_to is not null then
          perform public.push_enqueue_many(
            array(select r.sender_id from public.messages r
                   where r.id = new.reply_to and r.chapter_id = new.chapter_id and r.sender_id is not null),
            'chapter_reply', new.sender_id, new.conversation_id, null, null, new.id);
        end if;
        return null;
      end if;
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

-- ------------------------------------------------------------------ realtime: D23

-- A reaction on a chapter comment, and the Orga's hide of one, reach every active member, also one who joined after it: a
-- chapter thread is read in full (D23), so the since_join window does not apply (p_since stays null for a chapter comment).
do $$
declare
  v_def text := pg_get_functiondef('public.message_reactions_broadcast()'::regprocedure);
  v_new text;
begin
  v_new := replace(v_def, 'array[r.account_id, v_message.sender_id], v_message.created_at)',
                   'array[r.account_id, v_message.sender_id],
                                                         case when v_message.chapter_id is null then v_message.created_at end)');
  if v_new = v_def then
    raise exception 'message_reactions_broadcast: the group recipients were not found';
  end if;
  execute v_new;


  -- Chapter comments and the reactions on them go out under their own events (chapter.message.new, chapter.message.reaction): a
  -- device that still runs the app from before the buddy reads (a cached PWA in the release window) does not know them and would
  -- draw a comment in the group chat, unveiled. message.new and message.reaction stay the chat's and the 1:1's.
  v_def := pg_get_functiondef('public.message_reactions_broadcast()'::regprocedure);
  v_new := replace(v_def, $a$perform realtime.send(v_payload, 'message.reaction', public.member_topic(v_member), true);$a$,
    $b$perform realtime.send(
        case when v_message.chapter_id is null then v_payload
             else v_payload || jsonb_build_object('chapter_id', v_message.chapter_id) end,
        case when v_message.chapter_id is null then 'message.reaction' else 'chapter.message.reaction' end,
        public.member_topic(v_member), true);$b$);
  if v_new = v_def then
    raise exception 'message_reactions_broadcast: the group send was not found';
  end if;
  execute v_new;

  v_def := pg_get_functiondef('public.messages_broadcast_new()'::regprocedure);
  v_new := replace(v_def, $a$perform realtime.send(to_jsonb(new), 'message.new', public.member_topic(v_member), true);$a$,
    $b$perform realtime.send(to_jsonb(new), case when new.chapter_id is null then 'message.new' else 'chapter.message.new' end,
                          public.member_topic(v_member), true);$b$);
  if v_new = v_def then
    raise exception 'messages_broadcast_new: the group send was not found';
  end if;
  execute v_new;

  v_def := pg_get_functiondef('public.message_hidden_changed(public.messages)'::regprocedure);
  v_new := replace(v_def, 'array[p_message.sender_id], p_message.created_at)',
                   'array[p_message.sender_id],
                                                case when p_message.chapter_id is null then p_message.created_at end)');
  if v_new = v_def then
    raise exception 'message_hidden_changed: the group recipients were not found';
  end if;
  execute v_new;
end;
$$;

-- ------------------------------------------------------------------ the chat's last message

-- As in 20261110120000_conversations.sql, but a chapter comment is no news for the conversation: last_message_at is the chat's
-- (inbox() and inbox_summary() skip a group whose cursor is at or past it, and a comment must not defeat that shortcut; a
-- thread's own unread has its cursors).
create or replace function public.messages_touch_conversation()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if new.chapter_id is not null then
    return null;
  end if;
  update public.conversations
     set last_message_at = greatest(last_message_at, new.created_at)
   where id = new.conversation_id;
  return null;
end;
$$;

-- ------------------------------------------------------------------ D7: the report names the chapter

do $$
declare
  v_def text := pg_get_functiondef('public.report_chat_message(uuid, text, text)'::regprocedure);
  v_new text;
begin
  v_new := replace(v_def, 'public.group_messages_readable(v_conversation, p_message, p_one => true) g;',
                          'public.group_messages_readable(v_conversation, p_message, p_one => true, p_with_chapters => true) g;');
  if v_new = v_def then
    raise exception 'report_chat_message: the message lookup was not found';
  end if;
  v_def := v_new;
  v_new := replace(v_def, $a$nullif(public.message_excerpt(v_msg), ''), 'message');$a$,
    $b$nullif(left(concat_ws(E'\n', public.chapter_label(v_msg.chapter_id), public.message_excerpt(v_msg)), 2000), ''), 'message');$b$);
  if v_new = v_def then
    raise exception 'report_chat_message: the excerpt was not found';
  end if;
  execute v_new;
end;
$$;

-- ------------------------------------------------------------------ export

-- Her export: the switch, and in each group her chapter comments with their chapter and book (and the spoiler mark), her
-- markers and her cursors in the threads.
do $$
declare
  v_def text := pg_get_functiondef('public.export_my_data()'::regprocedure);
  v_new text;
  v_head text;
  v_tail text;
  v_pos integer;
begin
  v_new := replace(v_def, $a$'groups', n.groups,$a$, $b$'groups', n.groups, 'buddy_replies', n.buddy_replies,$b$);
  if v_new = v_def then
    raise exception 'export_my_data: the notification settings were not found';
  end if;
  v_def := v_new;

  v_pos := position($a$'groups', coalesce(($a$ in v_def);
  if v_pos = 0 then
    raise exception 'export_my_data: the groups were not found';
  end if;
  v_head := left(v_def, v_pos - 1);
  v_tail := substr(v_def, v_pos);

  v_new := replace(v_tail, $a$'book', case when m.kind = 'book' then m.book end)$a$,
    $b$'book', case when m.kind = 'book' then m.book end,
                          -- A chapter comment (G11): the chapter it was written in, and the spoiler mark.
                          'spoiler', m.spoiler,
                          'chapter', case when m.chapter_id is not null then
                                        (select jsonb_build_object('buddy_read_id', ch.buddy_read_id, 'position', ch.position,
                                                                   'kind', ch.kind, 'title', ch.title, 'book_title', br.book_title)
                                           from public.buddy_read_chapters ch
                                           join public.buddy_reads br on br.id = ch.buddy_read_id
                                          where ch.id = m.chapter_id) end)$b$);
  if v_new = v_tail then
    raise exception 'export_my_data: the group messages'' book was not found';
  end if;
  v_tail := v_new;
  v_new := replace(v_tail, $a$'muted_until', gm.muted_until,$a$,
    $b$'muted_until', gm.muted_until,
               -- Her markers in the group's buddy reads (G11): the chapter she has read through, nothing else is recorded.
               'buddy_marks', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'buddy_read_id', k.buddy_read_id, 'book_title', br.book_title,
                          'read_through', k.read_through, 'updated_at', k.updated_at)
                        order by k.updated_at, k.buddy_read_id)
                   from public.buddy_read_marks k
                   join public.buddy_reads br on br.id = k.buddy_read_id
                  where br.conversation_id = g.conversation_id and k.member_id = v_uid), '[]'::jsonb),
               -- Where she read to in each chapter thread (the unread cursor).
               'buddy_cursors', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'buddy_read_id', ch.buddy_read_id, 'position', ch.position, 'kind', ch.kind, 'title', ch.title,
                          'book_title', br.book_title, 'last_read_at', cu.last_read_at)
                        order by br.created_at, ch.position)
                   from public.buddy_read_cursors cu
                   join public.buddy_read_chapters ch on ch.id = cu.chapter_id
                   join public.buddy_reads br on br.id = ch.buddy_read_id
                  where br.conversation_id = g.conversation_id and cu.member_id = v_uid), '[]'::jsonb),$b$);
  if v_new = v_tail then
    raise exception 'export_my_data: the group''s muted_until was not found';
  end if;
  execute v_head || v_new;
end;
$$;
