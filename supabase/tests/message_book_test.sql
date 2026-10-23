-- The book card in a chat message (docs/plans/groups.md, package G7):
--   supabase test db
--
-- A message of kind `book` carries one book (messages.book, a jsonb block) and her optional words in `body`: „Lese
-- gerade“ (reading: the page, of how many), „Gerade beendet“ (finished: stars, one line) or a passage (quote, with its
-- page). `message_book_valid` holds the Feed's limits and shapes and no other keys; `send_book` is the one way in, for a
-- 1:1 conversation and for a group she is in (post_message's gate, idempotency, rate and order), and drops nulls, trims
-- and keeps the ISBN as digits. The row rides with the page and the quote; a reply and a reaction treat it like any
-- message; the export lists the payload; a 1:1 push says which kind it was (and a group's is still no push: G5).

begin;
select plan(95);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('BOOKMSG', 'book message tests', 50);

create or replace function tests.member(p_name text)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          lower(p_name) || '-' || v_id || '@example.com',
          jsonb_build_object('terms_accepted', true, 'invite_code', 'BOOKMSG', 'name', p_name),
          now(), now(), now());
  update public.profiles
     set birth_date = '1985-06-15', city = 'Leipzig', lat = 51.3397, lng = 12.3731, genres = array['lyrik'],
         completed_at = now()
   where id = v_id;
  insert into public.books (profile_id, kind, position, title) values (v_id, 'top', 1, 'Emma');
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

-- A device of hers (the push is only queued for a member who has one).
create or replace function tests.device(p_name text)
returns void language sql as $$
  select public.save_push_subscription('https://push.example.test/' || p_name || '-' || gen_random_uuid(),
                                       repeat('B', 87), repeat('a', 22), 'Testbrowser ' || p_name);
$$;

create or replace function tests.events(p_recipient uuid, p_media text)
returns integer language sql security definer as $$
  select count(*)::int from public.push_events
   where recipient = p_recipient and kind = 'message' and media is not distinct from p_media;
$$;

grant usage on schema tests to authenticated;
grant execute on all functions in schema tests to authenticated;

select tests.member('Ida')   as ida \gset
select tests.member('Berit') as berit \gset
select tests.member('Clara') as clara \gset
select tests.member('Dora')  as dora \gset
select tests.member('Fay')   as fay \gset
select tests.connect(:'ida', :'berit') as c_ib \gset
select tests.connect(:'ida', :'clara') \gset
select tests.connect(:'ida', :'dora') \gset
select tests.connect(:'berit', :'clara') \gset
select tests.connect(:'fay', :'dora') as c_fd \gset

-- ------------------------------------------------------------------- the shape

select ok(to_regprocedure('public.send_book(uuid, jsonb, text, uuid, uuid, uuid, boolean)') is not null, 'send_book exists');
select ok(has_function_privilege('authenticated', 'public.send_book(uuid, jsonb, text, uuid, uuid, uuid, boolean)', 'execute'),
  'for a signed-in member');
select ok(not has_function_privilege('anon', 'public.send_book(uuid, jsonb, text, uuid, uuid, uuid, boolean)', 'execute'), 'and not for anon');
select ok(not has_function_privilege('authenticated',
    'public.post_message(uuid, text, text, uuid, text, text, integer, integer, text, integer, smallint[], uuid, jsonb, uuid, boolean)', 'execute'),
  'the shared insert stays closed');
select is((select is_nullable from information_schema.columns
            where table_schema = 'public' and table_name = 'messages' and column_name = 'book'),
  'YES', 'messages.book is there and may be empty');
select ok((select provolatile = 'i' from pg_proc where oid = 'public.message_book_valid(jsonb)'::regprocedure),
  'message_book_valid is immutable (a check may ask it)');

-- --------------------------------------------------- the payload, by itself

select is(public.message_book_valid('{"status":"reading","title":"Emma"}'), true, 'a reading card needs a title only');
select is(public.message_book_valid('{"status":"reading","title":"Emma","author":"Jane Austen","cover":"books/0123456789abcdef0123456789abcdef.webp","isbn":"9783596904323","progress_page":120,"page_count":380}'),
  true, 'with everything a reading card may have');
select is(public.message_book_valid('{"status":"reading","title":"Emma","progress_page":380,"page_count":380}'), true, 'the last page');
select is(public.message_book_valid('{"status":"finished","title":"Emma","rating":4,"verdict":"Klüger als ihr Ruf."}'), true, 'a finished card');
select is(public.message_book_valid('{"status":"finished","title":"Emma"}'), true, 'with neither stars nor a line');
select is(public.message_book_valid('{"status":"quote","title":"Emma","quote":"Es ist eine allgemein anerkannte Wahrheit.","quote_page":1}'),
  true, 'a passage with its page');
select is(public.message_book_valid('{"status":"quote","title":"Emma","quote":"Ein Satz."}'), true, 'or without');
select is(public.message_book_valid('{"status":"reading","title":"Emma","author":null,"cover":null,"isbn":null,"progress_page":null}'),
  true, 'a JSON null is none');
select is(public.message_book_valid(null), false, 'no payload is no card');
select is(public.message_book_valid('[]'), false, 'an array is none');
select is(public.message_book_valid('{"status":"next","title":"Emma"}'), false, '„Lese ich als Nächstes“ stays in the Feed');
select is(public.message_book_valid('{"status":"buddy","title":"Emma"}'), false, 'and „Wer liest mit?“');
select is(public.message_book_valid('{"title":"Emma"}'), false, 'a status is needed');
select is(public.message_book_valid('{"status":"reading"}'), false, 'a title is needed');
select is(public.message_book_valid('{"status":"reading","title":""}'), false, 'not an empty one');
select is(public.message_book_valid(jsonb_build_object('status', 'reading', 'title', repeat('x', 200))), true, 'a title of 200');
select is(public.message_book_valid(jsonb_build_object('status', 'reading', 'title', repeat('x', 201))), false, 'not 201');
select is(public.message_book_valid(jsonb_build_object('status', 'reading', 'title', 'Emma', 'author', repeat('x', 201))), false, 'an author of 201');
select is(public.message_book_valid('{"status":"reading","title":"Emma","blurb":"Hans Castorp"}'), false, 'no other keys (the Klappentext stays in the Feed)');
select is(public.message_book_valid('{"status":"reading","title":"Emma","cover":"https://evil.example/c.jpg"}'), false, 'a cover only as a path in covers');
select is(public.message_book_valid('{"status":"reading","title":"Emma","cover":"books/xyz.jpg"}'), false, 'of the right name');
select is(public.message_book_valid('{"status":"reading","title":"Emma","isbn":"12345"}'), false, 'an ISBN of 10 or 13');
select is(public.message_book_valid('{"status":"reading","title":"Emma","progress_page":0}'), false, 'page 0');
select is(public.message_book_valid('{"status":"reading","title":"Emma","progress_page":10001}'), false, 'page 10001');
select is(public.message_book_valid('{"status":"reading","title":"Emma","progress_page":"12"}'), false, 'a page that is text');
select is(public.message_book_valid('{"status":"reading","title":"Emma","progress_page":1.5}'), false, 'a page that is not whole');
select is(public.message_book_valid('{"status":"reading","title":"Emma","progress_page":120,"page_count":100}'), false, 'a page past the count');
select is(public.message_book_valid('{"status":"reading","title":"Emma","page_count":100}'), false, 'a count without a page');
select is(public.message_book_valid('{"status":"finished","title":"Emma","progress_page":12}'), false, 'a page only while reading');
select is(public.message_book_valid('{"status":"reading","title":"Emma","rating":4}'), false, 'stars only when finished');
select is(public.message_book_valid('{"status":"reading","title":"Emma","verdict":"Gut."}'), false, 'a verdict only when finished');
select is(public.message_book_valid('{"status":"finished","title":"Emma","rating":0}'), false, 'stars 1…');
select is(public.message_book_valid('{"status":"finished","title":"Emma","rating":6}'), false, '…5');
select is(public.message_book_valid(jsonb_build_object('status', 'finished', 'title', 'Emma', 'verdict', repeat('x', 140))), true, 'a verdict of 140');
select is(public.message_book_valid(jsonb_build_object('status', 'finished', 'title', 'Emma', 'verdict', repeat('x', 141))), false, 'not 141');
select is(public.message_book_valid('{"status":"quote","title":"Emma"}'), false, 'a passage needs its words');
select is(public.message_book_valid('{"status":"quote","title":"Emma","quote":""}'), false, 'not empty ones');
select is(public.message_book_valid(jsonb_build_object('status', 'quote', 'title', 'Emma', 'quote', repeat('x', 400))), true, 'a passage of 400');
select is(public.message_book_valid(jsonb_build_object('status', 'quote', 'title', 'Emma', 'quote', repeat('x', 401))), false, 'not 401');
select is(public.message_book_valid('{"status":"reading","title":"Emma","quote":"Ein Satz."}'), false, 'a passage only for a passage');
select is(public.message_book_valid('{"status":"reading","title":"Emma","quote_page":3}'), false, 'and its page');
select is(public.message_book_valid('{"status":"quote","title":"Emma","quote":"Ein Satz.","quote_page":10001}'), false, 'a passage on page 10001');

-- -------------------------------------------------------- the table's own rules

select throws_ok(format($$ insert into public.messages (conversation_id, sender_id, kind, body, client_id)
                           values (%L, %L, 'book', '', gen_random_uuid()) $$, :'c_ib', :'ida'),
  '23514', null, 'a book message without its payload is refused');
select throws_ok(format($$ insert into public.messages (conversation_id, sender_id, kind, body, client_id, book)
                           values (%L, %L, 'text', 'Hallo', gen_random_uuid(), '{"status":"reading","title":"Emma"}') $$, :'c_ib', :'ida'),
  '23514', null, 'and a payload on any other kind');
select throws_ok(format($$ insert into public.messages (conversation_id, sender_id, kind, body, client_id, book)
                           values (%L, %L, 'book', '', gen_random_uuid(), '{"status":"next","title":"Emma"}') $$, :'c_ib', :'ida'),
  '23514', null, 'and a payload that is no card');
select throws_ok(format($$ insert into public.messages (conversation_id, sender_id, kind, body, client_id, book)
                           values (%L, %L, 'book', %L, gen_random_uuid(), '{"status":"reading","title":"Emma"}') $$, :'c_ib', :'ida', repeat('x', 2001)),
  '23514', null, 'and words past 2000 characters');

-- ------------------------------------------------------------------- in a 1:1 chat

select tests.act_as(:'ida');
select gen_random_uuid() as k1 \gset
select (public.send_book(:'c_ib',
  '{"status":"reading","title":"  Middlemarch ","author":"George Eliot","cover":"books/0123456789abcdef0123456789abcdef.jpg","isbn":"978-3-596-90432-3","progress_page":120,"page_count":null,"verdict":null}',
  '  Das zieht sich. ', :'k1')).id as m1 \gset
reset role;

select is((select kind from public.messages where id = :'m1'), 'book', 'a book card is a message of kind book');
select is((select body from public.messages where id = :'m1'), 'Das zieht sich.', 'her words are the body, trimmed');
select is((select book from public.messages where id = :'m1'),
  '{"status":"reading","title":"Middlemarch","author":"George Eliot","cover":"books/0123456789abcdef0123456789abcdef.jpg","isbn":"9783596904323","progress_page":120}'::jsonb,
  'the payload keeps no nulls, a trimmed title and the ISBN as digits');
select is((select sender_id from public.messages where id = :'m1'), :'ida'::uuid, 'it is hers');

select tests.act_as(:'ida');
select is((public.send_book(:'c_ib', '{"status":"reading","title":"Middlemarch","progress_page":120}', 'Anders', :'k1')).id, :'m1'::uuid,
  'the same client id is the same message, whatever it carries now');
select throws_ok(format($$ select public.send_book(%L, '{"status":"reading","title":"Emma"}', '', %L) $$, :'c_fd', :'k1'),
  '23505', 'message_client_id_reused', 'and not another conversation''s');
select throws_ok(format($$ select public.send_message(%L, 'Hallo', %L) $$, :'c_ib', :'k1'),
  '23505', 'message_client_id_reused', 'nor a text under a card''s id');

select (public.send_book(:'c_ib',
  '{"status":"finished","title":"Emma","author":"Jane Austen","rating":4,"verdict":"Klüger als ihr Ruf, und Emma lernt wirklich."}',
  '', gen_random_uuid())).id as m2 \gset
select (public.send_book(:'c_ib',
  '{"status":"quote","title":"Emma","quote":"Es ist eine allgemein anerkannte Wahrheit.","quote_page":1}',
  null, gen_random_uuid())).id as m3 \gset
select (public.send_book(:'c_ib', '{"status":"finished","title":"Emma"}', '', gen_random_uuid())).id as m4 \gset
reset role;
select is((select string_agg(book ->> 'status', ',' order by created_at) from public.messages where conversation_id = :'c_ib' and kind = 'book'),
  'reading,finished,quote,finished', 'all three kinds, in the order sent');
select is((select body from public.messages where id = :'m3'), '', 'no words is an empty body');

select tests.act_as(:'berit');
select is((select string_agg(m.kind || ':' || coalesce(m.book ->> 'title', ''), ',' order by m.created_at, m.id)
             from public.conversation_messages(:'c_ib', null, 50) m where m.kind <> 'system'),
  'book:Middlemarch,book:Emma,book:Emma,book:Emma', 'the other member reads the cards with the page');
select is((select book ->> 'quote_page' from public.conversation_message(:'m3')), '1', 'and a single one by its id (the quote of an answer)');

select throws_ok($$ select public.send_book(gen_random_uuid(), '{"status":"reading","title":"Emma"}', '', gen_random_uuid()) $$,
  '23514', 'message_conversation_unavailable', 'no card into a conversation that is not there');
select throws_ok(format($$ select public.send_book(%L, '{"status":"reading","title":"Emma"}', '', gen_random_uuid()) $$, :'c_fd'),
  '23514', 'message_conversation_unavailable', 'nor into somebody else''s');
select throws_ok(format($$ select public.send_book(%L, '{"status":"next","title":"Emma"}', '', gen_random_uuid()) $$, :'c_ib'),
  '23514', 'message_book_invalid', 'a refused payload says so');
select throws_ok(format($$ select public.send_book(%L, null, '', gen_random_uuid()) $$, :'c_ib'),
  '23514', 'message_book_invalid', 'no payload too');
select throws_ok(format($$ select public.send_book(%L, '{"status":"reading","title":"Emma","progress_page":"7"}', '', gen_random_uuid()) $$, :'c_ib'),
  '23514', 'message_book_invalid', 'a page typed as text too');
select throws_ok(format($$ select public.send_book(%L, '{"status":"reading","title":"Emma"}', %L, gen_random_uuid()) $$, :'c_ib', repeat('x', 2001)),
  '23514', 'message_too_long', 'her words go to 2000');
select lives_ok(format($$ select public.send_book(%L, '{"status":"reading","title":"Emma"}', %L, gen_random_uuid()) $$, :'c_ib', repeat('x', 2000)),
  'and 2000 go');
select throws_ok(format($$ select public.send_book(%L, '{"status":"quote","title":"  ","quote":"Ein Satz."}', '', gen_random_uuid()) $$, :'c_ib'),
  '23514', 'message_book_invalid', 'a title of blanks is none');
select throws_ok(format($$ select public.send_book(%L, '{"status":"reading","title":"Emma"}', '', null) $$, :'c_ib'),
  '23514', 'message_client_id_required', 'a client id is needed');
reset role;

select set_config('request.jwt.claims', '', true);
set local role authenticated;
select throws_ok($$ select public.send_book(gen_random_uuid(), '{"status":"reading","title":"Emma"}', '', gen_random_uuid()) $$,
  '42501', 'not_signed_in', 'and a member who is not signed in sends nothing');
reset role;

-- an answer, a reaction
select tests.act_as(:'berit');
select (public.send_message(:'c_ib', 'Und, lohnt es sich?', gen_random_uuid(), :'m2')).reply_to as answers \gset
select is(:'answers'::uuid, :'m2'::uuid, 'a card is answered like any message');
select (public.send_book(:'c_ib', '{"status":"reading","title":"Persuasion","progress_page":12}', '', gen_random_uuid(), :'m2')).reply_to as bookans \gset
select is(:'bookans'::uuid, :'m2'::uuid, 'a card may answer a card');
select lives_ok(format($$ insert into public.message_reactions (message_id, account_id, emoji) values (%L, %L, '❤️') $$, :'m2', :'berit'),
  'a heart on a finished book is a reaction like any other');
reset role;

-- ---------------------------------------------------------------------- a group

select tests.act_as(:'ida');
select public.create_group('Krimi-Runde', array[:'berit', :'clara']::uuid[], gen_random_uuid()) as g \gset
select (public.send_book(:'g', '{"status":"reading","title":"Verity","author":"Colleen Hoover","cover":"books/fedcba9876543210fedcba9876543210.png","progress_page":212,"page_count":330}',
  'Boah, die Wendung!', gen_random_uuid())).id as gm1 \gset
reset role;
select is((select kind || ':' || (book ->> 'title') from public.messages where id = :'gm1'), 'book:Verity', 'a member sends a card into her group');

select tests.act_as(:'berit');
select is((select m.book ->> 'cover' from public.conversation_messages(:'g', null, 50) m where m.id = :'gm1'),
  'books/fedcba9876543210fedcba9876543210.png', 'another member reads it, with the cover path');
select (public.send_book(:'g', '{"status":"finished","title":"Verity","rating":5}', '', gen_random_uuid(), :'gm1')).reply_to as gans \gset
select is(:'gans'::uuid, :'gm1'::uuid, 'and answers it');
reset role;

select tests.act_as(:'dora');
select throws_ok(format($$ select public.send_book(%L, '{"status":"reading","title":"Emma"}', '', gen_random_uuid()) $$, :'g'),
  '23514', 'message_conversation_unavailable', 'somebody who is not in the group sends nothing into it');
reset role;

select tests.act_as(:'clara');
select public.leave_group(:'g');
select throws_ok(format($$ select public.send_book(%L, '{"status":"reading","title":"Emma"}', '', gen_random_uuid()) $$, :'g'),
  '23514', 'message_conversation_unavailable', 'a member who left sends nothing into it either');
reset role;

-- ---------------------------------------------------------------------- push

select tests.act_as(:'berit');
select tests.device('berit');
reset role;
select tests.act_as(:'ida');
select public.send_book(:'c_ib', '{"status":"reading","title":"Emma","progress_page":3}', '', gen_random_uuid());
select public.send_book(:'c_ib', '{"status":"finished","title":"Emma"}', '', gen_random_uuid());
select public.send_book(:'c_ib', '{"status":"quote","title":"Emma","quote":"Ein Satz."}', '', gen_random_uuid());
select public.send_message(:'c_ib', 'Und ein Text', gen_random_uuid());
reset role;
select is(tests.events(:'berit', 'book_reading'), 1, 'a reading card is a push of its own kind');
select is(tests.events(:'berit', 'book_finished'), 1, 'a finished one too');
select is(tests.events(:'berit', 'book_quote'), 1, 'and a passage');
select is(tests.events(:'berit', null), 1, 'a text stays a plain message push');

select tests.act_as(:'ida');
select public.send_book(:'g', '{"status":"finished","title":"Verity"}', '', gen_random_uuid());
reset role;
select is((select count(*)::int from public.push_events where media = 'book_finished' and conversation_id = :'c_ib'), 1,
  'the card in the group is a push of the group (group_message), not of this 1:1 chat');
select throws_ok($$ insert into public.push_events (recipient, kind, media) values (gen_random_uuid(), 'message', 'book_other') $$,
  '23514', null, 'the push event knows no other book kind');

-- ------------------------------------------------------------------- the list

select tests.act_as(:'berit');
select is((select e -> 'last_book' ->> 'title' from jsonb_array_elements(public.inbox() -> 'conversations') e
            where e ->> 'conversation_id' = :'c_ib'), null, 'the list row of a conversation whose last message is a text has no card');
reset role;
select tests.act_as(:'ida');
select public.send_book(:'c_ib', '{"status":"finished","title":"Emma","rating":4}', '', gen_random_uuid());
reset role;
select tests.act_as(:'berit');
select is((select e ->> 'last_kind' || ':' || (e -> 'last_book' ->> 'title') || ':' || (e -> 'last_book' ->> 'rating')
             from jsonb_array_elements(public.inbox() -> 'conversations') e where e ->> 'conversation_id' = :'c_ib'),
  'book:Emma:4', 'a 1:1 row carries the card of its last message');
select is((select e -> 'last_book' ->> 'title' from jsonb_array_elements(public.inbox() -> 'conversations') e
            where e ->> 'conversation_id' = :'g'), 'Verity', 'a group row too, from the message the preview is read from');
reset role;
-- a block between her and the sender: the group's last readable message is not the sender's card
select tests.act_as(:'ida');
select public.send_book(:'g', '{"status":"quote","title":"Geheim","quote":"Nur Ida."}', '', gen_random_uuid());
reset role;
insert into public.blocks (blocker_id, blocked_id) values (:'berit', :'ida');
select tests.act_as(:'berit');
select isnt((select e -> 'last_book' ->> 'title' from jsonb_array_elements(public.inbox() -> 'conversations') e
              where e ->> 'conversation_id' = :'g'), 'Geheim', 'a card of a member she blocked never reaches her list');
reset role;
delete from public.blocks where blocker_id = :'berit';
select tests.act_as(:'berit');
select is((select e -> 'last_book' ->> 'title' from jsonb_array_elements(public.inbox() -> 'conversations') e
            where e ->> 'conversation_id' = :'g'), 'Geheim', 'and does again once the block is gone');
select is((select count(*)::int from jsonb_array_elements(public.inbox() -> 'conversations') e where e ->> 'kind' = 'group'), 1, 'one group row');
reset role;

-- -------------------------------------------------------------------- export

select tests.act_as(:'ida');
select is(jsonb_path_query_first(public.export_my_data(),
           '$.conversations[*].messages[*] ? (@.book.status == "quote")') -> 'book' ->> 'quote',
  'Es ist eine allgemein anerkannte Wahrheit.', 'her export lists a book message with its payload');
select is(jsonb_path_query_first(public.export_my_data(),
           '$.conversations[*].messages[*] ? (@.body == "Und ein Text")') -> 'book',
  'null'::jsonb, 'and null on any other message');
reset role;

select * from finish();
rollback;
