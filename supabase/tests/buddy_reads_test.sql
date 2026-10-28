-- Buddy reads in the database (docs/plans/groups.md, G11, D18–D23, „Buddy reads: one book and its chapters inside a group“):
--   supabase test db
--
-- Who runs it (D21): only an admin starts, divides, renames, adds to, removes from, finishes, archives or reopens a buddy read;
-- a member, a stranger, one who left, was removed or is banned cannot; at most three active per group. The division by count
-- (with grouping), by pages, „Das ganze Buch“ last, only while no chapter has comments, no removal of one with comments,
-- renaming free. Her marker: own row, 0 … the last chapter, visible to members but not across a block. Chapter comments are
-- group messages with a chapter_id: the chat never shows them and a thread never shows another's; text, a reply, a photo, a
-- KLIPY GIF and a „Stelle“ are accepted, voice and the other cards are refused (D20); spoiler only on a comment; a reply stays
-- inside its chapter; an archived read refuses comments, a finished one does not; D23, a later joiner reads every thread in
-- full; D6 inside a thread; cursors and counts (a blocked sender is not counted); inbox() ignores chapter comments; the reply
-- push (chapter_reply) to the answered writer only, not for a muted group, a switch off, a block, a member who left; D7's
-- report names the chapter and the Orga hides the comment; her export and her deletion; a group's deletion takes its reads.

begin;
select plan(204);

create schema if not exists tests;

insert into public.invite_codes (code, label, max_uses) values ('BUDDYREADS', 'buddy read tests', 100);

create or replace function tests.member(p_name text)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          lower(p_name) || '-' || v_id || '@example.com',
          jsonb_build_object('terms_accepted', true, 'invite_code', 'BUDDYREADS', 'name', p_name),
          now(), now(), now());
  update public.profiles
     set birth_date = '1985-06-15', city = 'Leipzig', lat = 51.3397, lng = 12.3731, genres = array['lyrik']
   where id = v_id;
  insert into public.books (profile_id, kind, position, title) values (v_id, 'top', 1, 'Emma');
  update public.profiles set completed_at = now() where id = v_id;
  -- A device each, so the push rules have somebody to push to.
  insert into public.push_subscriptions (profile_id, endpoint, p256dh, auth)
  values (v_id, 'https://push.example.test/' || v_id, repeat('B', 87), repeat('a', 22));
  return v_id;
end;
$$;

create or replace function tests.connect(p_a uuid, p_b uuid)
returns uuid language plpgsql as $$
declare v_id uuid;
begin
  insert into public.connections (requester_id, addressee_id, status, responded_at)
  values (p_a, p_b, 'accepted', now())
  returning id into v_id;
  return (select id from public.conversations where connection_id = v_id);
end;
$$;

create or replace function tests.act_as(p_id uuid)
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
  set local role authenticated;
end;
$$;

create or replace function tests.group_of(p_creator uuid, p_title text, p_members uuid[])
returns uuid language plpgsql as $$
declare v_id uuid;
begin
  perform tests.act_as(p_creator);
  v_id := public.create_group(p_title, p_members, gen_random_uuid());
  reset role;
  update public.chat_group_rate_log set created_at = now() - interval '2 days' where actor_id = p_creator;
  return v_id;
end;
$$;

-- The chapter of a read at a position (the tables are no member's to read).
create or replace function tests.ch(p_read uuid, p_pos integer)
returns uuid language sql security definer as $$
  select id from public.buddy_read_chapters where buddy_read_id = p_read and position = p_pos;
$$;

-- What the caller reads of the group chat or of a thread, oldest first: the words ('<image>' / '<gif>' for a picture, a
-- system line as [key], [spoiler] after a veiled one).
create or replace function tests.thread(p_conv uuid, p_chapter uuid default null)
returns text language sql as $$
  select coalesce(string_agg(case when m.kind = 'system' then '[' || m.body || ']'
                                  when m.kind = 'media' then '<' || m.media_kind || '>'
                                  when m.kind = 'book' then '{' || (m.book ->> 'status') || '}'
                                  else m.body end || case when m.spoiler then '[spoiler]' else '' end,
                          ' | ' order by m.created_at, m.id), '')
    from public.conversation_messages(p_conv, null, 200, null, p_chapter) m;
$$;

create or replace function tests.events(p_recipient uuid, p_kind text, p_conv uuid default null)
returns integer language sql security definer as $$
  select count(*)::int from public.push_events
   where recipient = p_recipient and kind = p_kind and (p_conv is null or conversation_id = p_conv);
$$;

create or replace function tests.object(p_name text, p_mime text)
returns void language sql as $$
  insert into storage.objects (bucket_id, name, metadata)
  values ('chat-media', p_name, jsonb_build_object('mimetype', p_mime, 'size', 1234));
$$;

create or replace function tests.visible(p_name text)
returns integer language sql security invoker as $$
  select count(*)::int from storage.objects where bucket_id = 'chat-media' and name = p_name;
$$;

-- The markers of a read as the caller sees them: name=n.
create or replace function tests.marks(p_read uuid)
returns text language sql as $$
  select coalesce(string_agg(e ->> 'name' || '=' || (e ->> 'read_through'), ' ' order by e ->> 'name'), '')
    from jsonb_array_elements(public.buddy_read(p_read) -> 'marks') e;
$$;

-- The count and the unread of one chapter in the caller's screen.
create or replace function tests.cnt(p_read uuid, p_pos integer)
returns text language sql as $$
  select (e ->> 'count') || '/' || (e ->> 'unread')
    from jsonb_array_elements(public.buddy_read(p_read) -> 'chapters') e
   where (e ->> 'position')::int = p_pos;
$$;

grant usage on schema tests to authenticated;
grant execute on all functions in schema tests to authenticated;

select tests.member('Ida')   as ida \gset
select tests.member('Berit') as berit \gset
select tests.member('Clara') as clara \gset
select tests.member('Dora')  as dora \gset
select tests.member('Emma')  as emma \gset
select tests.member('Fay')   as fay \gset
select tests.member('Greta') as greta \gset
select tests.member('Hanna') as hanna \gset
select tests.member('Jana')  as jana \gset
select tests.member('Olga')  as olga \gset
update public.accounts set role = 'admin' where id = :'olga';

-- Ida knows Berit, Clara, Dora, Emma, Greta, Hanna and Jana; Fay is a stranger. Berit and Clara know Ida only.
select tests.connect(:'ida', :'berit') \gset
select tests.connect(:'ida', :'clara') \gset
select tests.connect(:'ida', :'dora') \gset
select tests.connect(:'ida', :'emma') \gset
select tests.connect(:'ida', :'greta') \gset
select tests.connect(:'ida', :'hanna') \gset
select tests.connect(:'ida', :'jana') \gset
select tests.group_of(:'ida', 'Krimi-Runde', array[:'berit', :'clara', :'dora', :'emma', :'greta']::uuid[]) as g \gset
select tests.group_of(:'ida', 'Zweite Runde', array[:'berit', :'clara']::uuid[]) as g2 \gset
select tests.connect(:'berit', :'clara') as c_bc \gset

-- ------------------------------------------------------------------ the shape

select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public'
              and p.proname in ('create_buddy_read', 'set_buddy_chapters', 'rename_buddy_chapter', 'add_buddy_chapter',
                                'remove_buddy_chapter', 'finish_buddy_read', 'archive_buddy_read', 'reopen_buddy_read',
                                'set_buddy_mark', 'buddy_read', 'group_buddy_reads')
              and has_function_privilege('authenticated', p.oid, 'execute')
              and not has_function_privilege('anon', p.oid, 'execute')), 11,
  'the eleven functions are for a signed-in member and not for a visitor');
select ok(not has_function_privilege('authenticated', 'public.buddy_read_manage(uuid)', 'execute')
          and not has_function_privilege('authenticated', 'public.buddy_read_changed(uuid)', 'execute')
          and not has_function_privilege('authenticated', 'public.group_chapter_of(uuid, uuid)', 'execute'),
  'the helpers are internal');
select is((select count(*)::int from information_schema.table_privileges
            where table_schema = 'public' and grantee in ('anon', 'authenticated')
              and table_name in ('buddy_reads', 'buddy_read_chapters', 'buddy_read_marks', 'buddy_read_cursors')), 0,
  'none of the four tables has a grant');
select is((select count(*)::int from pg_class where relname in ('buddy_reads', 'buddy_read_chapters', 'buddy_read_marks', 'buddy_read_cursors')
              and relrowsecurity), 4, 'and row level security is on');

-- ------------------------------------------------------------------ who starts one (D21)

select tests.act_as(:'berit');
select throws_ok(format($$ select public.create_buddy_read(%L, '{"title":"Emma"}', gen_random_uuid()) $$, :'g'),
  '23514', 'group_not_admin', 'a member cannot start a buddy read');
reset role;
select tests.act_as(:'fay');
select throws_ok(format($$ select public.create_buddy_read(%L, '{"title":"Emma"}', gen_random_uuid()) $$, :'g'),
  '23514', 'group_unavailable', 'nor a stranger');
reset role;
select tests.act_as(:'ida');
select throws_ok(format($$ select public.create_buddy_read(%L, '{"title":""}', gen_random_uuid()) $$, :'g'),
  '23514', 'buddy_read_book_invalid', 'a book needs a title');
select throws_ok(format($$ select public.create_buddy_read(%L, '{"title":"Emma","status":"reading"}', gen_random_uuid()) $$, :'g'),
  '23514', 'buddy_read_book_invalid', 'and nothing but title, author, cover and ISBN');
select throws_ok(format($$ select public.create_buddy_read(%L, '{"title":"Emma","cover":"http://x/y.jpg"}', gen_random_uuid()) $$, :'g'),
  '23514', 'buddy_read_book_invalid', 'the cover is our copy (feed_book_posts'' check)');
select throws_ok(format($$ select public.create_buddy_read(%L, '{"title":"Emma"}', null) $$, :'g'),
  '23514', 'buddy_read_client_id_required', 'a client id makes it idempotent');
select public.create_buddy_read(:'g', '{"title":" Emma ","author":"Jane Austen","isbn":"978-3-15-000005-2"}',
                                '00000000-0000-0000-0000-0000000000a1') as r1 \gset
select is(public.create_buddy_read(:'g', '{"title":"Emma"}', '00000000-0000-0000-0000-0000000000a1'), :'r1'::uuid,
  'a retry with the same client id is the same read');
select throws_ok(format($$ select public.create_buddy_read(%L, '{"title":"Emma"}', '00000000-0000-0000-0000-0000000000a1') $$, :'g2'),
  '23505', 'buddy_read_client_id_reused', 'but not into another group');
select is((public.buddy_read(:'r1') -> 'book')::text, '{"isbn": "9783150000052", "title": "Emma", "author": "Jane Austen"}',
  'the book is trimmed, the ISBN as the Feed keeps it');
select is(tests.thread(:'g'), '[group_created] | [buddy_read_started]', 'the chat says so with a line');
reset role;
select is((select actor_id::text || ':' || buddy_read_id::text from public.messages
            where conversation_id = :'g' and body = 'buddy_read_started'), :'ida' || ':' || :'r1',
  'the line names who and which read');
select is((select count(*)::int from public.buddy_reads where conversation_id = :'g'), 1, 'one read so far');

-- at most three active
select tests.act_as(:'ida');
select public.create_buddy_read(:'g', '{"title":"Effi Briest"}', gen_random_uuid()) as r2 \gset
select public.create_buddy_read(:'g', '{"title":"Middlemarch"}', gen_random_uuid()) as r3 \gset
select throws_ok(format($$ select public.create_buddy_read(%L, '{"title":"Ulysses"}', gen_random_uuid()) $$, :'g'),
  '23514', 'buddy_read_limit', 'a fourth active one is refused');
select public.archive_buddy_read(:'r3');
select lives_ok(format($$ select public.create_buddy_read(%L, '{"title":"Ulysses"}', gen_random_uuid()) $$, :'g'),
  'an archived one does not count');
select throws_ok(format($$ select public.reopen_buddy_read(%L) $$, :'r3'),
  '23514', 'buddy_read_limit', 'and taking it back is one of the three again');
reset role;

-- ------------------------------------------------------------------ dividing: admins only, also while empty

select tests.act_as(:'berit');
select throws_ok(format($$ select public.set_buddy_chapters(%L, 'count', 22) $$, :'r1'),
  '23514', 'group_not_admin', 'a member cannot divide (the read is still empty)');
select throws_ok(format($$ select public.add_buddy_chapter(%L, 'Kapitel 1') $$, :'r1'),
  '23514', 'group_not_admin', 'nor add a chapter');
select throws_ok(format($$ select public.finish_buddy_read(%L) $$, :'r1'),
  '23514', 'group_not_admin', 'nor finish');
select throws_ok(format($$ select public.archive_buddy_read(%L) $$, :'r1'),
  '23514', 'group_not_admin', 'nor archive');
select throws_ok(format($$ select public.reopen_buddy_read(%L) $$, :'r3'),
  '23514', 'group_not_admin', 'nor take one back');
reset role;
select tests.act_as(:'fay');
select throws_ok(format($$ select public.set_buddy_chapters(%L, 'count', 22) $$, :'r1'),
  '23514', 'buddy_read_unavailable', 'a stranger is told nothing of it');
select throws_ok(format($$ select public.buddy_read(%L) $$, :'r1'),
  '23514', 'buddy_read_unavailable', 'and cannot read it');
select throws_ok(format($$ select public.group_buddy_reads(%L) $$, :'g'),
  '23514', 'group_unavailable', 'nor list the group''s reads');
reset role;

select tests.act_as(:'ida');
select is(public.group_buddy_reads(:'g') -> 0 ->> 'chapter_count', '0', 'a read starts without chapters');
select is(public.set_buddy_chapters(:'r1', 'count', 22), 22, 'by count: 22 chapters');
select is((select string_agg((e ->> 'position') || ':' || (e ->> 'kind') || ':' || (e ->> 'title'), ' ' order by (e ->> 'position')::int)
             from jsonb_array_elements(public.buddy_read(:'r1') -> 'chapters') e
            where (e ->> 'position')::int in (1, 2, 22, 23)),
  '1:chapter:Kapitel 1 2:chapter:Kapitel 2 22:chapter:Kapitel 22 23:end:Das ganze Buch', '„Kapitel 1“ … „Kapitel 22“ and „Das ganze Buch“ last');
select is(jsonb_array_length(public.buddy_read(:'r1') -> 'chapters'), 23, 'twenty-three threads');
select is(public.set_buddy_chapters(:'r2', 'count', 61, 2), 31, 'grouped „je 2“: 31 threads for 61 chapters');
select is((select string_agg(e ->> 'title', ' ' order by (e ->> 'position')::int)
             from jsonb_array_elements(public.buddy_read(:'r2') -> 'chapters') e
            where (e ->> 'position')::int in (1, 2, 31, 32)),
  'Kapitel 1–2 Kapitel 3–4 Kapitel 61 Das ganze Buch', 'their rows read „Kapitel 1–2“, the odd last one alone');
select is(public.set_buddy_chapters(:'r2', 'pages', null, null, 230), 5, 'by pages: 230 pages, 50 a part: 5 parts');
select is((select string_agg((e ->> 'title') || '@' || coalesce(e #>> '{pages,start}', '-') || '-' || coalesce(e #>> '{pages,end}', '-'), ' '
                             order by (e ->> 'position')::int)
             from jsonb_array_elements(public.buddy_read(:'r2') -> 'chapters') e),
  'Kapitel 1@1-50 Kapitel 2@51-100 Kapitel 3@101-150 Kapitel 4@151-200 Kapitel 5@201-230 Das ganze Buch@---',
  'with their pages, the last one short');
select is(public.buddy_read(:'r2') ->> 'chapters_from', 'pages', 'the read remembers how it was divided');
select throws_ok(format($$ select public.set_buddy_chapters(%L, 'count', 0) $$, :'r2'), '23514', 'buddy_chapters_invalid', 'no chapter at all');
select throws_ok(format($$ select public.set_buddy_chapters(%L, 'count', 101) $$, :'r2'), '23514', 'buddy_chapters_invalid', 'more than 100');
select throws_ok(format($$ select public.set_buddy_chapters(%L, 'count', 10, 6) $$, :'r2'), '23514', 'buddy_chapters_invalid', 'or grouped by 6');
select throws_ok(format($$ select public.set_buddy_chapters(%L, 'pages', null, 50, 10000) $$, :'r2'), '23514', 'buddy_chapters_invalid',
  'above 100 parts by pages');
select throws_ok(format($$ select public.set_buddy_chapters(%L, 'words', 10) $$, :'r2'), '23514', 'buddy_chapters_invalid', 'by nothing else');
reset role;

-- ------------------------------------------------------------------ renaming and adding: free

select tests.act_as(:'berit');
select throws_ok(format($$ select public.rename_buddy_chapter(%L, 'Effis Tod') $$, tests.ch(:'r1', 3)),
  '23514', 'group_not_admin', 'a member cannot rename');
select throws_ok(format($$ select public.remove_buddy_chapter(%L) $$, tests.ch(:'r1', 22)),
  '23514', 'group_not_admin', 'nor remove');
reset role;
select tests.act_as(:'ida');
select is(public.rename_buddy_chapter(tests.ch(:'r1', 3), '  Effis Tod  '), 'Effis Tod', 'an admin renames, trimmed');
select throws_ok(format($$ select public.rename_buddy_chapter(%L, repeat('x', 121)) $$, tests.ch(:'r1', 3)),
  '23514', 'buddy_chapters_invalid', 'a title is 1 to 120 characters');
select is(public.add_buddy_chapter(:'r1', 'Nachwort') is not null, true, 'an admin adds one at the end');
select is((select string_agg((e ->> 'position') || ':' || (e ->> 'kind') || ':' || (e ->> 'title'), ' ' order by (e ->> 'position')::int)
             from jsonb_array_elements(public.buddy_read(:'r1') -> 'chapters') e
            where (e ->> 'position')::int >= 22),
  '22:chapter:Kapitel 22 23:chapter:Nachwort 24:end:Das ganze Buch', '„Das ganze Buch“ moved down, still last');
select throws_ok(format($$ select public.remove_buddy_chapter(%L) $$, tests.ch(:'r1', 24)),
  '23514', 'buddy_chapters_invalid', '„Das ganze Buch“ cannot be removed');
select lives_ok(format($$ select public.remove_buddy_chapter(%L) $$, tests.ch(:'r1', 23)), 'an empty chapter can');
select is((select string_agg((e ->> 'position') || ':' || (e ->> 'kind'), ' ' order by (e ->> 'position')::int)
             from jsonb_array_elements(public.buddy_read(:'r1') -> 'chapters') e
            where (e ->> 'position')::int >= 22), '22:chapter 23:end', 'the later ones moved up, no gap');
reset role;

-- Another group's read, to point a thread at the wrong group.
select tests.act_as(:'ida');
select public.create_buddy_read(:'g2', '{"title":"Emma"}', gen_random_uuid()) as rg2 \gset
select public.set_buddy_chapters(:'rg2', 'count', 3);
reset role;

-- ------------------------------------------------------------------ her marker (D19)

select tests.act_as(:'berit');
select is(public.set_buddy_mark(:'r1', 3), 3, 'Berit has read through chapter 3');
select throws_ok(format($$ select public.set_buddy_mark(%L, 23) $$, :'r1'), '23514', 'buddy_mark_invalid',
  'not past the last chapter („Das ganze Buch“ is no chapter to have read)');
select throws_ok(format($$ select public.set_buddy_mark(%L, -1) $$, :'r1'), '23514', 'buddy_mark_invalid', 'nor below 0');
select is(public.set_buddy_mark(:'r1', 22), 22, 'the last one is fine');
select is(public.set_buddy_mark(:'r1', 3), 3, 'and so is going back');
reset role;
select tests.act_as(:'ida');
select is(public.set_buddy_mark(:'r1', 5), 5, 'Ida has read through 5');
reset role;
select tests.act_as(:'fay');
select throws_ok(format($$ select public.set_buddy_mark(%L, 1) $$, :'r1'), '23514', 'buddy_read_unavailable', 'a stranger sets none');
reset role;
select is((select count(*)::int from public.buddy_read_marks where buddy_read_id = :'r1'), 2, 'one row each, nobody sets another''s');
select tests.act_as(:'clara');
select is(tests.marks(:'r1'), 'Berit=3 Ida=5', 'a member sees the group''s markers (a chapter, never a page)');
select is(public.buddy_read(:'r1') ->> 'read_through', '0', 'and her own: not started');
reset role;

-- ------------------------------------------------------------------ the chat and the threads

-- A chat message, then comments in chapters 1 and 2.
select tests.act_as(:'berit');
select (public.send_message(:'g', 'Hallo zusammen', gen_random_uuid())).id as chat1 \gset
select (public.send_message(:'g', 'Kapitel 1 war toll', gen_random_uuid(), p_chapter => tests.ch(:'r1', 1))).id as c1 \gset
select is((select chapter_id from public.conversation_message(:'c1')), tests.ch(:'r1', 1), 'a comment carries its chapter');
reset role;
select tests.act_as(:'clara');
select (public.send_message(:'g', 'Fand ich auch', gen_random_uuid(), p_chapter => tests.ch(:'r1', 1),
                            p_reply_to => :'c1')).id as c2 \gset
select (public.send_message(:'g', 'Zu Kapitel 2', gen_random_uuid(), p_chapter => tests.ch(:'r1', 2))).id as c3 \gset
reset role;
select tests.act_as(:'ida');
select is(tests.thread(:'g'), '[group_created] | [buddy_read_started] | [buddy_read_started] | [buddy_read_started] | [buddy_read_started] | Hallo zusammen',
  'the group chat never shows a chapter comment');
select is(tests.thread(:'g', tests.ch(:'r1', 1)), 'Kapitel 1 war toll | Fand ich auch', 'a thread shows its own');
select is(tests.thread(:'g', tests.ch(:'r1', 2)), 'Zu Kapitel 2', 'and not another''s');
select is(tests.thread(:'g', tests.ch(:'r1', 3)), '', 'an empty thread is empty');
select throws_ok(format($$ select * from public.conversation_messages(%L, null, 50, null, %L) $$, :'g', tests.ch(:'rg2', 1)),
  '23514', 'buddy_chapter_unavailable', 'a chapter of another group is no thread of this one');
select is((select count(*)::int from public.conversation_message(:'c2')), 1, 'a quoted comment is fetched by id');
reset role;
select tests.act_as(:'fay');
select throws_ok(format($$ select * from public.conversation_messages(%L, null, 50, null, %L) $$, :'g', tests.ch(:'r1', 1)),
  '23514', 'message_conversation_unavailable', 'a stranger reads no thread');
reset role;

-- where a comment may go
select tests.act_as(:'berit');
select throws_ok(format($$ select public.send_message(%L, 'x', gen_random_uuid(), p_chapter => %L) $$, :'g2', tests.ch(:'r1', 1)),
  '23514', 'message_chapter_unavailable', 'not into a chapter of another group''s read');
select throws_ok(format($$ select public.send_message(%L, 'x', gen_random_uuid(), p_chapter => %L) $$, :'g', tests.ch(:'rg2', 1)),
  '23514', 'message_chapter_unavailable', 'nor of this group''s into another''s');
select throws_ok(format($$ select public.send_message(%L, 'x', gen_random_uuid(), p_chapter => %L) $$, :'c_bc', tests.ch(:'r1', 1)),
  '23514', 'message_chapter_unavailable', 'nor into a 1:1 chat');
select throws_ok(format($$ select * from public.conversation_messages(%L, null, 50, null, %L) $$, :'c_bc', tests.ch(:'r1', 1)),
  '23514', 'buddy_chapter_unavailable', 'a 1:1 chat has no threads');
select throws_ok(format($$ select public.mark_read(%L, null, %L) $$, :'c_bc', tests.ch(:'r1', 1)),
  '23514', 'buddy_chapter_unavailable', 'nor a cursor for one');
select throws_ok(format($$ select public.send_message(%L, 'x', gen_random_uuid(), p_chapter => gen_random_uuid()) $$, :'g'),
  '23514', 'message_chapter_unavailable', 'nor into a chapter that is not there');
reset role;

-- what a comment can be (D20)
select tests.act_as(:'berit');
select lives_ok(
  format($$ insert into storage.objects (bucket_id, name, owner_id, metadata)
            values ('chat-media', %L, auth.uid()::text, '{"mimetype":"image/jpeg"}') $$,
         format('%s/%s/%s.jpg', :'g', :'berit', '11111111-1111-1111-1111-111111111111')),
  'a member uploads a photo into her folder of the group');
select lives_ok(
  format($$ insert into storage.objects (bucket_id, name, owner_id, metadata)
            values ('chat-media', %L, auth.uid()::text, '{"mimetype":"image/gif"}') $$,
         format('%s/%s/%s.gif', :'g', :'berit', '22222222-2222-2222-2222-222222222222')),
  'and an animated one');
select lives_ok(
  format($$ insert into storage.objects (bucket_id, name, owner_id, metadata)
            values ('chat-media', %L, auth.uid()::text, '{"mimetype":"image/jpeg"}') $$,
         format('%s/%s/%s.jpg', :'g', :'berit', '33333333-3333-3333-3333-333333333333')),
  'and another photo');
select (public.send_media(:'g', 'image', format('%s/%s/%s.jpg', :'g', :'berit', '11111111-1111-1111-1111-111111111111'), 800, 600,
                          gen_random_uuid(), p_chapter => tests.ch(:'r1', 1))).id as cp \gset
select is((select media_kind || ':' || chapter_id::text from public.conversation_message(:'cp')), 'image:' || tests.ch(:'r1', 1),
  'a photo is a comment (D20)');
select throws_ok(format($$ select public.send_media(%L, 'gif', %L, 800, 600, gen_random_uuid(), p_chapter => %L) $$, :'g',
                        format('%s/%s/%s.gif', :'g', :'berit', '22222222-2222-2222-2222-222222222222'), tests.ch(:'r1', 1)),
  '23514', 'message_chapter_kind', 'an uploaded GIF is not (a GIF is KLIPY''s address)');
select (public.send_gif(:'g', 'https://static.klipy.com/ii/abc/def.gif', 320, 240, gen_random_uuid(),
                        p_chapter => tests.ch(:'r1', 1))).id as cg \gset
select is((select media_kind from public.conversation_message(:'cg')), 'gif', 'a KLIPY GIF is');
select (public.send_book(:'g', '{"status":"quote","title":"Emma","author":"Jane Austen","quote":"Vanity working on a weak head.","quote_page":12}',
                         'Der Satz!', gen_random_uuid(), p_chapter => tests.ch(:'r1', 1))).id as cq \gset
select is((select book ->> 'status' from public.conversation_message(:'cq')), 'quote', 'a „Stelle“ is');
select throws_ok(format($$ select public.send_book(%L, '{"status":"reading","title":"Emma"}', '', gen_random_uuid(), p_chapter => %L) $$,
                        :'g', tests.ch(:'r1', 1)), '23514', 'message_chapter_kind', 'a „Lese gerade“ card is not');
select throws_ok(format($$ select public.send_voice(%L, %L, 3000, null, gen_random_uuid(), p_chapter => %L) $$, :'g',
                        format('%s/%s/%s.m4a', :'g', :'berit', gen_random_uuid()), tests.ch(:'r1', 1)),
  '23514', 'message_chapter_kind', 'a voice message is not (D20)');
reset role;
select throws_ok(format($$ select public.post_message(%L, 'media', '', gen_random_uuid(), 'voice', %L, null, null, null, 3000, null,
                                                       p_chapter => %L) $$, :'g',
                        format('%s/%s/%s.m4a', :'g', :'berit', gen_random_uuid()), tests.ch(:'r1', 1)),
  '23514', 'message_chapter_kind', 'not even through the shared insert');
select throws_ok(format($$ insert into public.messages (conversation_id, sender_id, kind, body, client_id, media_kind, media_path,
                                                         media_duration_ms, chapter_id)
                           values (%L, %L, 'media', '', gen_random_uuid(), 'voice', %L, 3000, %L) $$, :'g', :'berit',
                        format('%s/%s/%s.m4a', :'g', :'berit', gen_random_uuid()), tests.ch(:'r1', 1)),
  '23514', null, 'and the table says no to it (messages_chapter_kinds)');
select throws_ok(format($$ insert into public.messages (conversation_id, sender_id, kind, body, client_id, book, chapter_id)
                           values (%L, %L, 'book', '', gen_random_uuid(), '{"status":"finished","title":"Emma"}', %L) $$, :'g', :'berit',
                        tests.ch(:'r1', 1)),
  '23514', null, 'nor to a „Gerade beendet“ card');

-- the spoiler mark
select tests.act_as(:'berit');
select (public.send_message(:'g', 'Er ist es!', gen_random_uuid(), p_chapter => tests.ch(:'r1', 3), p_spoiler => true)).id as cs \gset
select is((select spoiler from public.conversation_message(:'cs')), true, 'a comment can carry the Spoiler mark');
select (public.send_media(:'g', 'image', format('%s/%s/%s.jpg', :'g', :'berit', '33333333-3333-3333-3333-333333333333'), 800, 600,
                          gen_random_uuid(), p_chapter => tests.ch(:'r1', 3), p_spoiler => true)).id as csp \gset
select is((select spoiler from public.conversation_message(:'csp')), true, 'so can a photo');
select throws_ok(format($$ select public.send_message(%L, 'x', gen_random_uuid(), p_spoiler => true) $$, :'g'),
  '23514', 'message_spoiler_unavailable', 'the mark is for a chapter comment only');
reset role;
select throws_ok(format($$ insert into public.messages (conversation_id, sender_id, kind, body, client_id, spoiler)
                           values (%L, %L, 'text', 'x', gen_random_uuid(), true) $$, :'g', :'berit'),
  '23514', null, 'and the table says so too');
select tests.act_as(:'ida');
select is(tests.thread(:'g', tests.ch(:'r1', 3)), 'Er ist es![spoiler] | <image>[spoiler]', 'a thread tells which are marked');
reset role;

-- a photo of a thread is readable like any group photo
select tests.act_as(:'clara');
select is(tests.visible(format('%s/%s/%s.jpg', :'g', :'berit', '11111111-1111-1111-1111-111111111111')), 1,
  'every member reads a photo of a thread (chat_media_readable)');
reset role;
select tests.act_as(:'fay');
select is(tests.visible(format('%s/%s/%s.jpg', :'g', :'berit', '11111111-1111-1111-1111-111111111111')), 0, 'a stranger does not');
reset role;

-- a reply stays inside its chapter
select tests.act_as(:'dora');
select (public.send_message(:'g', 'Hm', gen_random_uuid(), p_chapter => tests.ch(:'r1', 1), p_reply_to => :'c1')).id as hm \gset
select is((select reply_to from public.conversation_message(:'hm')), :'c1'::uuid, 'an answer in the same chapter');
select throws_ok(format($$ select public.send_message(%L, 'Hm', gen_random_uuid(), p_chapter => %L, p_reply_to => %L) $$,
                        :'g', tests.ch(:'r1', 2), :'c1'), '23514', 'message_reply_unavailable', 'not to a comment of another chapter');
select throws_ok(format($$ select public.send_message(%L, 'Hm', gen_random_uuid(), p_reply_to => %L) $$, :'g', :'c1'),
  '23514', 'message_reply_unavailable', 'nor from the chat to a comment');
select throws_ok(format($$ select public.send_message(%L, 'Hm', gen_random_uuid(), p_chapter => %L, p_reply_to => %L) $$,
                        :'g', tests.ch(:'r1', 1), :'chat1'), '23514', 'message_reply_unavailable', 'nor from a thread to the chat');
select lives_ok(format($$ select public.send_message(%L, 'Ja, Berit', gen_random_uuid(), p_reply_to => %L) $$, :'g', :'chat1'),
  'the chat answers the chat as ever');
reset role;

-- reactions on a comment
select tests.act_as(:'clara');
select lives_ok(format($$ insert into public.message_reactions (message_id, account_id, emoji) values (%L, %L, '❤️') $$, :'c1', :'clara'),
  'a member reacts to a comment');
select is((select count(*)::int from public.conversation_reactions(:'g', tests.ch(:'r1', 1))), 1, 'the thread''s reactions come with it');
select is((select count(*)::int from public.conversation_reactions(:'g')), 0, 'and not with the chat''s');
reset role;

-- ------------------------------------------------------------------ the reply push (D22)

select is(tests.events(:'berit', 'chapter_reply', :'g'), 2, 'Berit hears of the two answers to her comment (Clara''s and Dora''s)');
select is((select count(*)::int from public.push_events p join public.messages m on m.id = p.message_id
            where m.chapter_id is not null and p.kind <> 'chapter_reply'), 0,
  'a comment is no group_message push, for anybody');
select is((select count(*)::int from public.push_events where message_id = :'chat1' and kind = 'group_message'), 5,
  'while the chat message is one to each of the five others');
select is((select kind || ':' || actor::text || ':' || coalesce(media, '-') from public.push_events where message_id = :'c2'),
  'chapter_reply:' || :'clara' || ':-', 'the answer''s event names the answerer and the comment (never the words)');
select is((select count(*)::int from public.push_events where recipient = :'clara' and kind = 'chapter_reply'), 0,
  'nobody else is told: Clara wrote a reply and has none');
select is(public.push_delivery((select id from public.push_events where message_id = :'c2')) -> 'chapter',
  jsonb_build_object('buddy_read_id', :'r1'::uuid, 'position', 1, 'kind', 'chapter', 'book_title', 'Emma', 'title', 'Kapitel 1'),
  'the delivery says the chapter, for the title „Emma · Kapitel 1“ and the tap');
select is((public.push_delivery((select id from public.push_events where message_id = :'c2')) ->> 'wanted')::boolean, true,
  'and that the answer is still wanted');

select tests.act_as(:'berit');
select (public.send_message(:'g', 'Und ich auch', gen_random_uuid(), p_chapter => tests.ch(:'r1', 1), p_reply_to => :'c1')).id as own \gset
reset role;
select is(tests.events(:'berit', 'chapter_reply', :'g'), 2, 'an answer to herself is none');

select tests.act_as(:'berit');
select public.set_notification_prefs(p_buddy_replies := false);
select is((select buddy_replies from public.get_notification_prefs()), false, '„Antworten in Buddy-Reads“ can be turned off');
select is((select groups from public.get_notification_prefs()), true, 'and leaves „Nachrichten in Gruppen“ as it is');
reset role;
select tests.act_as(:'clara');
select public.send_message(:'g', 'Noch eine Antwort', gen_random_uuid(), p_chapter => tests.ch(:'r1', 1), p_reply_to => :'c1');
reset role;
select is(tests.events(:'berit', 'chapter_reply', :'g'), 2, 'with the switch off there is no push');
select tests.act_as(:'berit');
select public.set_notification_prefs(p_buddy_replies := true);
select public.set_group_mute(:'g', 'infinity');
reset role;
select tests.act_as(:'clara');
select public.send_message(:'g', 'Und noch eine', gen_random_uuid(), p_chapter => tests.ch(:'r1', 1), p_reply_to => :'c1');
reset role;
select is(tests.events(:'berit', 'chapter_reply', :'g'), 2, 'the group''s mute silences it too');
select tests.act_as(:'berit');
select public.set_group_mute(:'g', null);
select public.block_member(:'emma');
reset role;
select is(public.push_wanted(:'berit', :'emma', 'chapter_reply', null, :'g'), false, 'a block between the two: not wanted');
select tests.act_as(:'emma');
select throws_ok(format($$ select public.send_message(%L, 'Emma auch', gen_random_uuid(), p_chapter => %L, p_reply_to => %L) $$,
                        :'g', tests.ch(:'r1', 1), :'c1'),
  '23514', 'message_reply_unavailable', 'and across a block she cannot even answer (D6 inside a thread)');
reset role;
select tests.act_as(:'berit');
select public.unblock_member(:'emma');
reset role;
select is(public.push_wanted(:'berit', :'emma', 'chapter_reply', null, :'g'), true, 'unblocked: wanted again');
select tests.act_as(:'clara');
select public.send_message(:'g', 'Jetzt wieder', gen_random_uuid(), p_chapter => tests.ch(:'r1', 1), p_reply_to => :'c1');
reset role;
select is(tests.events(:'berit', 'chapter_reply', :'g'), 3, 'all of it off again and an answer is a push');

-- a member who left hears nothing
select tests.act_as(:'emma');
select (public.send_message(:'g', 'Emma meint', gen_random_uuid(), p_chapter => tests.ch(:'r1', 2))).id as ce \gset
select public.leave_group(:'g');
reset role;
select tests.act_as(:'clara');
select public.send_message(:'g', 'Emma, wirklich?', gen_random_uuid(), p_chapter => tests.ch(:'r1', 2), p_reply_to => :'ce');
reset role;
select is(tests.events(:'emma', 'chapter_reply', :'g'), 0, 'one who left the group hears no answer');

-- ------------------------------------------------------------------ cursors, counts, the inbox

select last_message_at as lma from public.conversations where id = :'g' \gset
select tests.act_as(:'berit');
select public.send_message(:'g', 'Spät in Kapitel 9', gen_random_uuid(), p_chapter => tests.ch(:'r1', 9));
reset role;
select is((select last_message_at from public.conversations where id = :'g'), :'lma'::timestamptz,
  'a chapter comment does not touch the conversation''s last_message_at (the chat''s shortcut stays)');
select tests.act_as(:'ida');
select is(tests.cnt(:'r1', 1), '10/10', 'Ida''s screen: ten comments in chapter 1, all new to her');
select is(tests.cnt(:'r1', 4), '0/0', 'none in chapter 4');
select is(tests.cnt(:'r1', 9), '1/1', 'and one in chapter 9, which she has not reached (the app veils it, the count is hers)');
select is((public.group_buddy_reads(:'g') -> 0 ->> 'unread')::int, 15, 'the pill counts the open chapters only: 1 to 5');
select is((select e ->> 'unread' from jsonb_array_elements(public.inbox() -> 'conversations') e where e ->> 'conversation_id' = :'g'),
  '2', 'inbox(): the chat''s two, no chapter comment');
select is((select e ->> 'last_body' from jsonb_array_elements(public.inbox() -> 'conversations') e where e ->> 'conversation_id' = :'g'),
  'group_left', 'and its last line is the chat''s (Emma''s leaving), though a comment is newer');
select is((select unread_total from public.inbox_summary()), 2, 'the tab''s count is the same: a comment lights nothing');
select is(public.mark_read(:'g', null, tests.ch(:'r1', 1)), 10, 'she reads the thread: ten new');
select is(tests.cnt(:'r1', 1), '10/0', 'chapter 1 has nothing new');
select is(public.mark_read(:'g', null, tests.ch(:'r1', 1)), 0, 'and again: nothing');
select is((public.group_buddy_reads(:'g') -> 0 ->> 'unread')::int, 5, 'the pill''s count fell by the thread');
select is((select e ->> 'unread' from jsonb_array_elements(public.inbox() -> 'conversations') e where e ->> 'conversation_id' = :'g'),
  '2', 'the chat''s unread did not move');
select is(public.mark_read(:'g'), 2, 'the chat''s cursor reads the chat''s two and no comment');
reset role;
select is((select count(*)::int from public.buddy_read_cursors where chapter_id = tests.ch(:'r1', 1) and member_id = :'ida'), 1,
  'the cursor is a row of the chapter');

-- Her chat cursor is at the chat's end: a new comment in a thread must not defeat the shortcut (last_read_at >= last_message_at)
select tests.act_as(:'berit');
select public.send_message(:'g', 'Noch ein Wort zu Kapitel 9', gen_random_uuid(), p_chapter => tests.ch(:'r1', 9));
reset role;
select ok((select m.last_read_at >= c.last_message_at from public.chat_group_members m join public.conversations c on c.id = m.conversation_id
            where m.conversation_id = :'g' and m.member_id = :'ida'), 'her cursor is still at or past the conversation''s last message');
select tests.act_as(:'ida');
select is((select e ->> 'unread' from jsonb_array_elements(public.inbox() -> 'conversations') e where e ->> 'conversation_id' = :'g'), '0',
  'the inbox says nothing new in the chat');
select is((select unread_total from public.inbox_summary()), 0, 'and so does the tab');
reset role;

-- ------------------------------------------------------------------ D6 inside a thread

-- Ida writes in chapter 1; Clara has a marker; then Ida blocks Clara.
select tests.act_as(:'clara');
select public.set_buddy_mark(:'r1', 2);
reset role;
select tests.act_as(:'ida');
select public.send_message(:'g', 'Ida schreibt', gen_random_uuid(), p_chapter => tests.ch(:'r1', 1));
select public.block_member(:'clara');
select is(tests.thread(:'g', tests.ch(:'r1', 1)),
  'Kapitel 1 war toll | <image> | <gif> | {quote} | Hm | Und ich auch | Ida schreibt',
  'Ida does not read Clara''s comments of the thread (nor the answers she wrote)');
select is(tests.cnt(:'r1', 1), '7/0', 'her screen does not count them: seven comments');
select is(tests.marks(:'r1'), 'Berit=3 Ida=5', 'nor does she see Clara''s marker');
select is((select count(*)::int from public.conversation_reactions(:'g', tests.ch(:'r1', 1))), 0, 'nor her reaction');
reset role;
select tests.act_as(:'clara');
select is(tests.thread(:'g', tests.ch(:'r1', 1)),
  'Kapitel 1 war toll | Fand ich auch | <image> | <gif> | {quote} | Hm | Und ich auch | Noch eine Antwort | Und noch eine | Jetzt wieder',
  'Clara does not read Ida''s');
select is(tests.marks(:'r1'), 'Berit=3 Clara=2', 'nor see her marker');
reset role;
select tests.act_as(:'berit');
select is(tests.marks(:'r1'), 'Berit=3 Clara=2 Ida=5', 'while everybody else sees both');
select is((select count(*)::int from public.conversation_messages(:'g', null, 200, null, tests.ch(:'r1', 1))), 11, 'and every comment');
reset role;

-- ------------------------------------------------------------------ D23: a later joiner reads every thread

select tests.act_as(:'ida');
select public.add_group_members(:'g', array[:'hanna']::uuid[]);
reset role;
select tests.act_as(:'hanna');
select is(tests.thread(:'g'), '[group_added]', 'a group by hand starts at her joining: she reads no chat from before');
select is((select count(*)::int from public.conversation_messages(:'g', null, 200, null, tests.ch(:'r1', 1))), 11,
  'but she reads the whole of chapter 1 (the eleven comments of the members she may see)');
select is(tests.thread(:'g', tests.ch(:'r1', 3)), 'Er ist es![spoiler] | <image>[spoiler]', 'and of chapter 3');
select is(tests.visible(format('%s/%s/%s.jpg', :'g', :'berit', '11111111-1111-1111-1111-111111111111')), 1,
  'a photo of a thread from before her joining is hers to read');
select is(tests.cnt(:'r1', 1), '11/0', 'nothing in it is new to her: the cursor is her joining');
reset role;
select tests.act_as(:'berit');
select public.send_message(:'g', 'Willkommen, Hanna', gen_random_uuid(), p_chapter => tests.ch(:'r1', 2));
reset role;
select tests.act_as(:'hanna');
select is(tests.cnt(:'r1', 2), '4/1', 'what is written after it is');
reset role;

-- ------------------------------------------------------------------ finished: still writable; archived: read-only

select tests.act_as(:'ida');
select public.finish_buddy_read(:'r1');
select is(public.buddy_read(:'r1') ->> 'status', 'finished', 'an admin finishes the read');
select is(public.group_buddy_reads(:'g') -> 0 ->> 'id', :'r2', 'the finished one moves behind the active ones');
reset role;
select tests.act_as(:'berit');
select lives_ok(format($$ select public.send_message(%L, 'Nach dem Ende', gen_random_uuid(), p_chapter => %L) $$, :'g', tests.ch(:'r1', 1)),
  'people talk after the last page: a finished read takes comments');
select is(public.set_buddy_mark(:'r1', 4), 4, 'and markers');
reset role;
select tests.act_as(:'ida');
select public.archive_buddy_read(:'r1');
select is(public.buddy_read(:'r1') ->> 'status', 'archived', 'an admin archives it');
reset role;
select tests.act_as(:'berit');
select throws_ok(format($$ select public.send_message(%L, 'Zu spät', gen_random_uuid(), p_chapter => %L) $$, :'g', tests.ch(:'r1', 1)),
  '23514', 'buddy_read_archived', 'an archived read refuses comments');
select throws_ok(format($$ select public.set_buddy_mark(%L, 5) $$, :'r1'), '23514', 'buddy_read_archived', 'and markers');
select is(tests.thread(:'g', tests.ch(:'r1', 3)), 'Er ist es![spoiler] | <image>[spoiler]', 'but it stays readable');
select throws_ok(format($$ insert into public.message_reactions (message_id, account_id, emoji) values (%L, %L, '😂') $$, :'c1', :'berit'),
  '42501', null, 'and a reaction is no longer taken');
reset role;
select tests.act_as(:'ida');
select throws_ok(format($$ select public.rename_buddy_chapter(%L, 'x') $$, tests.ch(:'r1', 1)), '23514', 'buddy_read_archived',
  'nor can it be edited');
select throws_ok(format($$ select public.set_buddy_chapters(%L, 'count', 4) $$, :'r1'), '23514', 'buddy_read_archived', 'or divided');
select public.reopen_buddy_read(:'r1');
select is(public.buddy_read(:'r1') ->> 'status', 'active', 'an admin takes it back');
select public.reopen_buddy_read(:'r1');
select is((public.buddy_read(:'r1') ->> 'archived_at') is null, true, 'again says nothing');
reset role;
select tests.act_as(:'berit');
select lives_ok(format($$ select public.send_message(%L, 'Wieder da', gen_random_uuid(), p_chapter => %L) $$, :'g', tests.ch(:'r1', 1)),
  'and the thread takes comments again');
reset role;

-- ------------------------------------------------------------------ a chapter with comments

select tests.act_as(:'ida');
select throws_ok(format($$ select public.remove_buddy_chapter(%L) $$, tests.ch(:'r1', 1)), '23514', 'buddy_chapter_has_comments',
  'a chapter with comments cannot be removed');
select throws_ok(format($$ select public.set_buddy_chapters(%L, 'count', 10) $$, :'r1'), '23514', 'buddy_chapters_locked',
  'nor can the division change');
select is(public.rename_buddy_chapter(tests.ch(:'r1', 1), 'Anfang'), 'Anfang', 'renaming stays free');
select is(public.add_buddy_chapter(:'r1', 'Anhang') is not null, true, 'and so does adding at the end');
select lives_ok(format($$ select public.remove_buddy_chapter(%L) $$, tests.ch(:'r1', 23)), 'an empty one goes (the one just added)');
select public.set_buddy_mark(:'r1', 22);
select public.remove_buddy_chapter(tests.ch(:'r1', 21));
select is(public.buddy_read(:'r1') ->> 'read_through', '21', 'a marker beyond a removed chapter moves back with the others');
reset role;

-- ------------------------------------------------------------------ D7: the report names the chapter, the Orga hides it

select tests.act_as(:'berit');
select lives_ok(format($$ select public.report_chat_message(%L, 'unangemessen') $$, :'hm'), 'Berit reports Dora''s comment');
reset role;
select is((select excerpt from public.reports where message_id = :'hm'), E'Anfang\nHm',
  'the excerpt names the chapter by its title (not the book), then the words');
select tests.act_as(:'olga');
select is(public.admin_report((select r.id from public.reports r where r.message_id = :'hm')) #>> '{message,excerpt}', E'Anfang\nHm',
  'the Orga reads it so');
select lives_ok(format($$ select public.admin_hide_message(%L) $$, :'hm'), 'and hides the comment');
reset role;
select tests.act_as(:'ida');
select is((select body || ':' || chapter_id::text from public.conversation_message(:'hm')), ':' || tests.ch(:'r1', 1),
  'the others see it blanked, in its chapter');
reset role;
select tests.act_as(:'dora');
select is((select body from public.conversation_message(:'hm')), 'Hm', 'its author still reads hers');
reset role;
select tests.act_as(:'ida');
select throws_ok(format($$ select public.admin_hide_message(%L) $$, :'hm'), '42501', null, 'a group admin is not the Orga');
reset role;

-- ------------------------------------------------------------------ several admins; a left, removed or banned one is none

select tests.act_as(:'ida');
select public.set_group_admin(:'g', :'greta', true);
select public.set_group_admin(:'g', :'dora', true);
select public.set_group_admin(:'g', :'hanna', true);
reset role;
select tests.act_as(:'dora');
select is(public.set_buddy_chapters(:'r2', 'count', 10), 10, 'an admin Ida made divides a read too (several admins, D5)');
select throws_ok(format($$ select public.set_buddy_chapters(%L, 'count', 12) $$, :'rg2'), '23514', 'buddy_read_unavailable',
  'but only in her own group');
reset role;
update public.accounts set banned_at = now() where id = :'greta';
select tests.act_as(:'ida');
select public.remove_group_member(:'g', :'dora');
reset role;
select tests.act_as(:'hanna');
select public.leave_group(:'g');
reset role;
select tests.act_as(:'greta');
select throws_ok(format($$ select public.create_buddy_read(%L, '{"title":"Emma"}', gen_random_uuid()) $$, :'g'),
  '23514', 'group_unavailable', 'a banned admin starts none');
select throws_ok(format($$ select public.set_buddy_chapters(%L, 'count', 5) $$, :'r2'), '23514', 'buddy_read_unavailable', 'divides none');
reset role;
select tests.act_as(:'dora');
select throws_ok(format($$ select public.create_buddy_read(%L, '{"title":"Emma"}', gen_random_uuid()) $$, :'g'),
  '23514', 'group_unavailable', 'a removed admin starts none');
select throws_ok(format($$ select public.archive_buddy_read(%L) $$, :'r2'), '23514', 'buddy_read_unavailable', 'archives none');
reset role;
select tests.act_as(:'hanna');
select throws_ok(format($$ select public.create_buddy_read(%L, '{"title":"Emma"}', gen_random_uuid()) $$, :'g'),
  '23514', 'group_unavailable', 'one who left starts none');
select throws_ok(format($$ select public.buddy_read(%L) $$, :'r1'), '23514', 'buddy_read_unavailable', 'and reads nothing of it any more');
select throws_ok(format($$ select * from public.conversation_messages(%L, null, 50, null, %L) $$, :'g', tests.ch(:'r1', 1)),
  '23514', 'message_conversation_unavailable', 'no thread either');
reset role;

-- ------------------------------------------------------------------ export

select tests.act_as(:'berit');
reset role;
select count(*)::int as nb from public.messages where sender_id = :'berit' and conversation_id = :'g' and chapter_id is not null \gset
select tests.act_as(:'berit');
select is((select count(*)::int from jsonb_array_elements(public.export_my_data() -> 'groups') gr
             cross join jsonb_array_elements(gr -> 'messages') m
            where gr ->> 'conversation_id' = :'g' and jsonb_typeof(m -> 'chapter') = 'object'), :'nb'::int,
  'her export lists every chapter comment of hers with its chapter');
select is((select m -> 'chapter' from jsonb_array_elements(public.export_my_data() -> 'groups') gr
             cross join jsonb_array_elements(gr -> 'messages') m
            where gr ->> 'conversation_id' = :'g' and m ->> 'body' = 'Kapitel 1 war toll'),
  jsonb_build_object('buddy_read_id', :'r1'::uuid, 'position', 1, 'kind', 'chapter', 'title', 'Anfang', 'book_title', 'Emma'),
  'the chapter''s position, title, book');
select is((select (m ->> 'spoiler')::boolean from jsonb_array_elements(public.export_my_data() -> 'groups') gr
             cross join jsonb_array_elements(gr -> 'messages') m
            where gr ->> 'conversation_id' = :'g' and m ->> 'body' = 'Er ist es!'), true, 'and the spoiler mark');
select is((select gr -> 'buddy_marks' from jsonb_array_elements(public.export_my_data() -> 'groups') gr where gr ->> 'conversation_id' = :'g')
            #>> '{0,read_through}', '4', 'her marker is in it');
select is(jsonb_array_length((select gr -> 'buddy_marks' from jsonb_array_elements(public.export_my_data() -> 'groups') gr
                               where gr ->> 'conversation_id' = :'g')), 1, 'one marker, hers');
select is(public.export_my_data() #>> '{notification_prefs,buddy_replies}', 'true', 'and the switch');
reset role;

-- ------------------------------------------------------------------ deletion

select tests.act_as(:'ida');
select public.add_group_members(:'g', array[:'jana']::uuid[]);
reset role;
select tests.act_as(:'jana');
select lives_ok(
  format($$ insert into storage.objects (bucket_id, name, owner_id, metadata)
            values ('chat-media', %L, auth.uid()::text, '{"mimetype":"image/jpeg"}') $$,
         format('%s/%s/%s.jpg', :'g', :'jana', '55555555-5555-5555-5555-555555555555')), 'Jana uploads a photo');
select public.send_message(:'g', 'Von Jana', gen_random_uuid(), p_chapter => tests.ch(:'r1', 1));
select public.send_media(:'g', 'image', format('%s/%s/%s.jpg', :'g', :'jana', '55555555-5555-5555-5555-555555555555'), 800, 600,
                         gen_random_uuid(), p_chapter => tests.ch(:'r1', 1));
select public.set_buddy_mark(:'r1', 2);
select public.mark_read(:'g', null, tests.ch(:'r1', 1));
reset role;
select is((select count(*)::int from public.buddy_read_marks where member_id = :'jana')
          + (select count(*)::int from public.buddy_read_cursors where member_id = :'jana'), 2, 'Jana has a marker and a cursor');
select tests.act_as(:'jana');
select lives_ok($$ select public.delete_my_account() $$, 'Jana deletes her account');
reset role;
select is((select count(*)::int from public.buddy_read_marks where member_id = :'jana')
          + (select count(*)::int from public.buddy_read_cursors where member_id = :'jana'), 0, 'her marker and cursor go with her');
select is((select count(*)::int from public.messages where chapter_id = tests.ch(:'r1', 1) and sender_id is null), 2,
  'her comments stay, anonymised');
select is((select count(*)::int from public.messages where chapter_id = tests.ch(:'r1', 1) and sender_id is null
              and media_kind = 'image' and media_path is null), 1, 'the photo''s file is let go');
select tests.act_as(:'berit');
select is(tests.thread(:'g', tests.ch(:'r1', 1)) like '%Von Jana%', true, 'the others still read her words');
reset role;

-- ------------------------------------------------------------------ a group's deletion takes its reads

select tests.group_of(:'ida', 'Dritte Runde', array[:'berit', :'hanna']::uuid[]) as g3 \gset
select tests.act_as(:'ida');
select public.create_buddy_read(:'g3', '{"title":"Ulysses"}', gen_random_uuid()) as r5 \gset
select public.set_buddy_chapters(:'r5', 'count', 2);
reset role;
select tests.act_as(:'berit');
select public.send_message(:'g3', 'Los geht''s', gen_random_uuid(), p_chapter => tests.ch(:'r5', 1));
select public.leave_group(:'g3');
reset role;
select tests.act_as(:'hanna');
select public.leave_group(:'g3');
reset role;
select tests.act_as(:'ida');
select public.leave_group(:'g3');
reset role;
select is((select count(*)::int from public.chat_groups where conversation_id = :'g3'), 0, 'the last member leaves: the group is gone');
select is((select count(*)::int from public.buddy_reads where id = :'r5')
        + (select count(*)::int from public.buddy_read_chapters where buddy_read_id = :'r5')
        + (select count(*)::int from public.messages where conversation_id = :'g3'), 0,
  'with its buddy reads, their chapters and the comments');

-- ------------------------------------------------------------------ the backfill: a call's group made before

insert into public.conversations (kind) values ('group') returning id as gc \gset
insert into public.chat_groups (conversation_id, title, history, created_by, book, created_at)
values (:'gc', 'Alte Runde', 'all', :'ida', '{"title":"Effi Briest","author":"Theodor Fontane","isbn":"9783150000052"}', now() - interval '3 days');
insert into public.chat_group_members (conversation_id, member_id, role) values (:'gc', :'ida', 'admin');
select is(public.buddy_reads_backfill(), 1, 'a group made from a call before gets its buddy read (a group by hand does not)');
select is((select row(book_title, book_author, book_isbn, created_by, status, chapters_from, source_post_id)::text from public.buddy_reads
            where conversation_id = :'gc'),
  row('Effi Briest', 'Theodor Fontane', '9783150000052', :'ida'::uuid, 'active', null::text, null::uuid)::text,
  'with the call''s book, her as its creator, active, not divided yet');
select is(public.buddy_reads_backfill(), 0, 'and once');

select * from finish();
rollback;
