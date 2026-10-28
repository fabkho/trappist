-- Custom chapters anywhere in a buddy read (docs/plans/groups.md, D18–D21 and D26): an admin inserts „Prolog“, „Epilog“ or
-- „Zwischenspiel“ between the chapters of a divided read, not only at the end.
--
--   add_buddy_chapter(read, title, before)   + p_before: the chapter the new one goes in front of (null: the end, before „Das
--                                            ganze Buch“, as before). The chapters from there on move one down in one statement
--                                            (the position's unique is deferred); a title is required when it is inserted (free,
--                                            1–120); the titles of the others do not change, only their positions.
--   MARKERS                                  her marker „Bis Kapitel n“ is stored as a position (buddy_read_marks.read_through, the
--                                            veil reads `position <= read_through`). An insert at position p moves every marker at
--                                            or beyond p one down, in the same transaction as the chapters: each member's marker
--                                            stays on the chapter it was on, the chapters she had read are still the ones she had
--                                            read, and the new chapter is open for her only where she has already gone past it
--                                            (it lies before her marker). A marker just before the new chapter (or an append) does
--                                            not move: the new one is ahead of her, veiled. remove_buddy_chapter already did the
--                                            same upwards and stays as it is.
--   chapter_label(chapter)                   a report's excerpt names the chapter by its title („Kapitel 7“, „Prolog“), not by its
--                                            position: a position stops being a number the member knows once a chapter is inserted
--   push_delivery().chapter.title            the title of the chapter a chapter_reply was written in (the push says „Buch · Prolog“)
--   admin_report().message.from_buddy_read  the Orga's report says it is a chapter comment by the message itself: the excerpt no longer
--                                            starts with „Kapitel n“ (a title may be „Prolog“), so the app cannot tell by the words
--   buddy_read().chapters[].title            null for a member while the chapter is ahead of her marker and its title is not a division's own
--                                            („Kapitel 3“, „Kapitel 1–2“): a custom title („Effis Tod“) must not reach a phone before
--                                            she has read that far. Admins get every title (they edit them). A chapter she opened
--                                            anyway asks for its title: buddy_chapter_title(chapter)
--   group_buddy_reads().read_through_title   the title of the chapter her marker stands on (the pill says „bis Prolog“)

-- ------------------------------------------------------------------ add a chapter anywhere

drop function public.add_buddy_chapter(uuid, text);

-- Adds a chapter (admins only; allowed with comments, at most 100). p_before null: at the end, before „Das ganze Buch“, and
-- p_title null then the next „Kapitel n“; on a read not divided yet it makes chapter 1 and „Das ganze Buch“. p_before a chapter of this
-- read (also „Das ganze Buch“: the same as the end): the new one takes its position, it and the later ones move one down, and a
-- title is required (a number would repeat one of the others). „Danach einfügen“ is „davor“ of the next one. Returns the id.
create function public.add_buddy_chapter(p_buddy_read uuid, p_title text default null, p_before uuid default null)
returns uuid
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_read public.buddy_reads;
  v_n integer;
  v_pos integer;
  v_k integer;
  v_title text := nullif(btrim(coalesce(p_title, ''), E' \t\n\r'), '');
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

  if p_before is null then
    v_pos := v_n + 1;
    -- The next number after the numbered ones („Kapitel 1–2“ counts as 2), not the count: a „Prolog“ is no chapter 1. Up to four
    -- digits: a title may be renamed to „Kapitel 99999999999“, which is no number to count on (and would overflow an integer).
    select coalesce(max(substring(c.title from '([0-9]+)$')::integer), v_n) + 1 into v_k
      from public.buddy_read_chapters c
     where c.buddy_read_id = p_buddy_read and c.kind = 'chapter' and c.title ~ '^Kapitel [0-9]{1,4}(–[0-9]{1,4})?$';
    v_title := coalesce(v_title, 'Kapitel ' || v_k);
  else
    select c.position into v_pos from public.buddy_read_chapters c where c.id = p_before and c.buddy_read_id = p_buddy_read;
    if not found then
      raise exception 'buddy_chapter_unavailable' using errcode = 'check_violation';
    end if;
    if v_title is null then
      raise exception 'buddy_chapters_invalid' using errcode = 'check_violation';
    end if;
  end if;
  if char_length(v_title) > 120 then
    raise exception 'buddy_chapters_invalid' using errcode = 'check_violation';
  end if;

  -- One statement: the chapter in front of which it goes, and every later one, one down („Das ganze Buch“ with them).
  update public.buddy_read_chapters c set position = c.position + 1 where c.buddy_read_id = p_buddy_read and c.position >= v_pos;
  -- Her marker stays on her chapter: the ones at or beyond the new position move with it (see the header).
  update public.buddy_read_marks k set read_through = k.read_through + 1, updated_at = now()
   where k.buddy_read_id = p_buddy_read and k.read_through >= v_pos;
  if not exists (select 1 from public.buddy_read_chapters c where c.buddy_read_id = p_buddy_read and c.kind = 'end') then
    insert into public.buddy_read_chapters (buddy_read_id, position, kind, title)
    values (p_buddy_read, v_pos + 1, 'end', 'Das ganze Buch');
  end if;
  insert into public.buddy_read_chapters (buddy_read_id, position, kind, title)
  values (p_buddy_read, v_pos, 'chapter', v_title)
  returning id into v_id;
  update public.buddy_reads b set chapters_from = coalesce(b.chapters_from, 'count') where b.id = p_buddy_read;
  perform public.buddy_read_changed(p_buddy_read);
  return v_id;
end;
$$;

comment on function public.add_buddy_chapter(uuid, text, uuid) is
  'An admin adds a chapter to a buddy read (allowed while chapters have comments, at most 100): at the end before „Das ganze '
  'Buch“ (p_before null; p_title null: „Kapitel n“), or in front of the chapter p_before (p_title then required, 1–120): the '
  'later ones, and every member''s marker at or beyond it, move one down, so no marker and no veil changes. Returns its id. '
  'Raises buddy_read_unavailable, group_not_admin, buddy_read_archived, buddy_chapter_unavailable, buddy_chapters_invalid.';

revoke all on function public.add_buddy_chapter(uuid, text, uuid) from public, anon;
grant execute on function public.add_buddy_chapter(uuid, text, uuid) to authenticated;

comment on table public.buddy_read_chapters is
  'A thread of a buddy read: a position (1…100, then „Das ganze Buch“ as kind end, always last, no gaps), a title (free: „Kapitel 3“, '
  '„Prolog“; an insert moves the positions, never the titles), an optional page range. A chapter with comments cannot be removed. '
  'No grant.';

-- ------------------------------------------------------------------ the report's excerpt

-- „Kapitel 7“ / „Prolog“ / „Das ganze Buch“: what a report's excerpt says about where a comment was. The chapter's title, not its
-- position (a position is not the number a member knows once a chapter was inserted); at most 60 characters, no book title (the
-- Orga reads where in the book, not which one).
create or replace function public.chapter_label(p_chapter uuid)
returns text
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select case when c.kind = 'end' then 'Das ganze Buch'
              -- Blanks and line breaks of a title are one blank: it cannot start a line of its own in the excerpt.
              else left(btrim(regexp_replace(c.title, '\s+', ' ', 'g')), 60) end
    from public.buddy_read_chapters c
   where c.id = p_chapter;
$$;

-- ------------------------------------------------------------------ the push names the chapter by its title

do $$
declare
  v_def text := pg_get_functiondef('public.push_delivery(uuid)'::regprocedure);
  v_new text;
begin
  v_new := replace(v_def, $a$'book_title', b.book_title)$a$, $b$'book_title', b.book_title, 'title', c.title)$b$);
  if v_new = v_def then
    raise exception 'push_delivery: the chapter object was not found';
  end if;
  execute v_new;
end;
$$;

-- ------------------------------------------------------------------ the pill names the chapter her marker stands on

do $$
declare
  v_def text := pg_get_functiondef('public.group_buddy_reads(uuid)'::regprocedure);
  v_new text;
begin
  v_new := replace(v_def, $a$'read_through', coalesce(k.read_through, 0),$a$,
    $b$'read_through', coalesce(k.read_through, 0),
             'read_through_title', (select c.title from public.buddy_read_chapters c
                                     where c.buddy_read_id = b.id and c.kind = 'chapter' and c.position = k.read_through),$b$);
  if v_new = v_def then
    raise exception 'group_buddy_reads: read_through was not found';
  end if;
  execute v_new;
end;
$$;

comment on function public.group_buddy_reads(uuid) is
  'The buddy reads of a group she is in: [{id, status, book, source_post_id, chapter_count, read_through (hers), read_through_title '
  '(the title of that chapter, null when not started), unread (new comments over her open chapters), created_at, finished_at, '
  'archived_at}], active first, then finished, then archived. Raises not_signed_in, group_unavailable.';

-- ------------------------------------------------------------------ the Orga's report knows a chapter comment

do $$
declare
  v_def text := pg_get_functiondef('public.admin_report(uuid)'::regprocedure);
  v_new text;
begin
  v_new := replace(v_def, E'                                  ''deleted'', r.message_id is null)',
    E'                                  ''deleted'', r.message_id is null,\n' ||
    E'                                  ''from_buddy_read'', case when gm.id is null then null else gm.chapter_id is not null end)');
  if v_new = v_def then
    raise exception 'admin_report: the message object was not found';
  end if;
  execute v_new;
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
  'created_at, hidden, deleted, from_buddy_read (a comment in a buddy read''s chapter; null once the message is gone)}: a report about one group message reaches '
  'the Orga only like this (D7), nothing else of the group, not even its name.';

-- ------------------------------------------------------------------ a veiled chapter's custom title stays on the server

-- The screen of a buddy read: as before, but a chapter ahead of her marker carries no custom title. The veil is the app's courtesy
-- (D19), and the app has always hidden a veiled row's title; but a free title („Effis Tod“) used to travel to every phone in the
-- group in this answer. Now it does not: `title` is null for a member where the chapter is ahead of her marker (position > marker)
-- and the title is not one a division wrote („Kapitel 3“, „Kapitel 1–2“: those say nothing, and the row names itself by them).
-- „Das ganze Buch“ and the chapters up to her marker keep theirs; an admin gets every title (the edit sheet renames them). The
-- counts and faces are the veil's as before.
do $$
declare
  v_def text := pg_get_functiondef('public.buddy_read(uuid)'::regprocedure);
  v_new text;
begin
  v_new := replace(v_def, $a$'title', c.title,$a$,
    $b$'title', case when c.kind = 'end' or v_me.role = 'admin'
                              or c.title ~ '^Kapitel [0-9]{1,4}(–[0-9]{1,4})?$'
                              or c.position <= coalesce((select k.read_through from public.buddy_read_marks k
                                                          where k.buddy_read_id = v_read.id and k.member_id = v_uid), 0)
                         then c.title end,$b$);
  if v_new = v_def then
    raise exception 'buddy_read: the chapter title was not found';
  end if;
  execute v_new;
end;
$$;

comment on function public.buddy_read(uuid) is
  'The screen of one buddy read: {id, conversation_id, status, book, source_post_id (if she may read the call), chapters_from, '
  'created_at, finished_at, archived_at, chapters [{id, position, kind, title, pages, count, unread}], marks [{id, name, '
  'avatar_path, updated_at, read_through}] (members she may see), read_through (hers), can_manage}. A chapter''s title is null '
  'for a member while the chapter is ahead of her marker and the title is not a division''s own („Kapitel n“); admins, „Das '
  'ganze Buch“ and the chapters up to her marker have it. Raises not_signed_in, buddy_read_unavailable.';

-- The title of a chapter she opens anyway („Trotzdem öffnen“, or a thread reached by its address): her own step, one chapter at a
-- time. Only for an active member of the group; null is a chapter that has none to give (no such chapter, another group's).
create function public.buddy_chapter_title(p_chapter uuid)
returns text
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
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
  if v_conversation is null or not public.group_member_active(v_conversation, v_uid) then
    raise exception 'buddy_chapter_unavailable' using errcode = 'check_violation';
  end if;
  return v_title;
end;
$$;

comment on function public.buddy_chapter_title(uuid) is
  'The title of one chapter of a buddy read in a group she is an active member of: what buddy_read() leaves out while the chapter is '
  'ahead of her marker, asked for when she opens it anyway. Raises not_signed_in, buddy_chapter_unavailable.';

revoke all on function public.buddy_chapter_title(uuid) from public, anon;
grant execute on function public.buddy_chapter_title(uuid) to authenticated;
