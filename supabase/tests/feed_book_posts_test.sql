-- The Feed's book posts (r10-feed-book; docs/plans/feed.md, kind book):
--   supabase test db
--
-- Shapes per status (reading with page and total, finished with stars and a verdict, next, buddy with a start day,
-- quote with its page; nothing of another status's fields; the cover only as a path in covers; words optional);
-- feed_post carries the book; the shelf tables have no grant; a buddy read: join / leave (idempotent, not her own, not on
-- another kind, not on a post she may not read, not while hidden), the count, the first faces and the list without
-- members she blocked; edit_post changes the words only; reports, export, deleting.

begin;
select plan(106);

create schema if not exists tests;

insert into public.invite_codes (code, label, max_uses) values ('FEEDBOOK', 'feed book tests', 50);

create or replace function tests.member(p_name text)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          lower(p_name) || '-' || v_id || '@example.com',
          jsonb_build_object('terms_accepted', true, 'invite_code', 'FEEDBOOK', 'name', p_name),
          now(), now(), now());
  update public.profiles
     set birth_date = '1985-06-15', city = 'Leipzig', lat = 51.3397, lng = 12.3731, genres = array['lyrik']
   where id = v_id;
  insert into public.books (profile_id, kind, position, title) values (v_id, 'top', 1, 'Emma');
  update public.profiles set completed_at = now() where id = v_id;
  return v_id;
end;
$$;

create or replace function tests.connect(p_a uuid, p_b uuid)
returns void language plpgsql as $$
begin
  insert into public.connections (requester_id, addressee_id, status, responded_at)
  values (p_a, p_b, 'accepted', now());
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


grant usage on schema tests to authenticated;
grant execute on all functions in schema tests to authenticated;

-- Anna posts; Berit and Cora are her friends; Clara is nobody's; Dora is a friend of Anna who joins and is blocked; Olga organises.
select tests.member('Anna')  as anna_id  \gset
select tests.member('Berit') as berit_id \gset
select tests.member('Cora')  as cora_id  \gset
select tests.member('Clara') as clara_id \gset
select tests.member('Dora')  as dora_id  \gset
select tests.member('Olga')  as olga_id  \gset
select tests.connect(:'anna_id', :'berit_id');
select tests.connect(:'anna_id', :'cora_id');
select tests.connect(:'anna_id', :'dora_id');
update public.accounts set role = 'admin' where id = :'olga_id';

-- ---------------------------------------------------------------- the shapes

select tests.act_as(:'anna_id');
select public.create_post(gen_random_uuid(), 'book', 'all', 'Seit zwei Wochen jeden Abend ein Kapitel.', null, null,
  '{"status":"reading","title":"Der Zauberberg","author":"Thomas Mann","cover":"books/0123456789abcdef0123456789abcdef.jpg","isbn":"978-3-596-90432-3","blurb":"Hans Castorp besucht seinen Vetter.","progress_page":320,"page_count":1008}') as b1 \gset
select is((select kind from public.feed_posts where id = :'b1'), 'book', 'a book post is a post of kind book');
select is((select body from public.feed_posts where id = :'b1'), 'Seit zwei Wochen jeden Abend ein Kapitel.', 'her words are the body');
select is(public.feed_post(:'b1') -> 'book' ->> 'title', 'Der Zauberberg', 'feed_post carries the book');
select is(public.feed_post(:'b1') -> 'book' ->> 'status', 'reading', 'with its status');
select is(public.feed_post(:'b1') -> 'book' ->> 'progress_page', '320', 'and the page');
select is(public.feed_post(:'b1') -> 'book' ->> 'page_count', '1008', 'of how many');
select is(public.feed_post(:'b1') -> 'book' ->> 'isbn', '9783596904323', 'the ISBN keeps its digits only');
select is(public.feed_post(:'b1') -> 'book' ->> 'cover', 'books/0123456789abcdef0123456789abcdef.jpg', 'and the cover path');
select is(public.feed_post(:'b1') ->> 'poll', null, 'a book post has no poll');
select is(public.feed_post(:'b1') -> 'book' ->> 'joined', 'false', 'nobody joined a book that is read');

select public.create_post(gen_random_uuid(), 'book', 'all', null, null, null, '{"status":"reading","title":"Effi Briest","progress_page":12}') as b_nototal \gset
select is(public.feed_post(:'b_nototal') -> 'book' ->> 'page_count', null, 'the total is optional');
select is((select body from public.feed_posts where id = :'b_nototal'), null, 'and her words');

select public.create_post(gen_random_uuid(), 'book', 'all', null, null, null, '{"status":"reading","title":"Ohne Seite"}') as b_nopage \gset
select is(public.feed_post(:'b_nopage') -> 'book' ->> 'progress_page', null, 'a reading post may have no page at all');

select public.create_post(gen_random_uuid(), 'book', 'friends', 'In zwei Tagen durch.', null, null,
  '{"status":"finished","title":"Verity","author":"Colleen Hoover","rating":4,"verdict":"Ein Thriller, bei dem ich nachts das Licht anließ."}') as b2 \gset
select is(public.feed_post(:'b2') -> 'book' ->> 'rating', '4', 'a finished book has stars');
select is(public.feed_post(:'b2') -> 'book' ->> 'verdict', 'Ein Thriller, bei dem ich nachts das Licht anließ.', 'and a verdict');

select public.create_post(gen_random_uuid(), 'book', 'all', null, null, null, '{"status":"next","title":"Middlemarch","author":"George Eliot"}') as b_next \gset
select is(public.feed_post(:'b_next') -> 'book' ->> 'status', 'next', 'next needs nothing more');

select public.create_post(gen_random_uuid(), 'book', 'all', 'Wer liest mit?', null, null,
  format('{"status":"buddy","title":"Homo faber","author":"Max Frisch","starts_on":"%s"}', (current_date + 14)::text)::jsonb) as b3 \gset
select is(public.feed_post(:'b3') -> 'book' ->> 'starts_on', (current_date + 14)::text, 'a buddy read has the day it starts');

select public.create_post(gen_random_uuid(), 'book', 'all', 'Der letzte Satz.', null, null,
  '{"status":"quote","title":"Effi Briest","author":"Theodor Fontane","quote":"Ach, Luise, lass … das ist ein zu weites Feld.","quote_page":299}') as b4 \gset
select is(public.feed_post(:'b4') -> 'book' ->> 'quote', 'Ach, Luise, lass … das ist ein zu weites Feld.', 'a quote post holds the passage');
select is(public.feed_post(:'b4') -> 'book' ->> 'quote_page', '299', 'and its page');

select throws_ok($$ select public.create_post(gen_random_uuid(), 'book', 'all', null, null, null, null) $$, '23514', 'feed_book_invalid', 'a book post needs its book');
select throws_ok($$ select public.create_post(gen_random_uuid(), 'book', 'all', null, null, null, '{"status":"reading"}') $$, '23514', 'feed_book_invalid', 'a title');
select throws_ok($$ select public.create_post(gen_random_uuid(), 'book', 'all', null, null, null, '{"status":"gelesen","title":"X"}') $$, '23514', 'feed_book_invalid', 'a status it knows');
select throws_ok($$ select public.create_post(gen_random_uuid(), 'book', 'all', null, null, null, '{"status":"reading","title":"X","cover":"https://evil.example/c.jpg"}') $$, '23514', 'feed_book_invalid', 'a cover only as a path in covers');
select throws_ok($$ select public.create_post(gen_random_uuid(), 'book', 'all', null, null, null, '{"status":"reading","title":"X","isbn":"12345"}') $$, '23514', 'feed_book_invalid', 'a real ISBN');
select throws_ok(format($$ select public.create_post(gen_random_uuid(), 'book', 'all', null, null, null, %L) $$, jsonb_build_object('status', 'reading', 'title', repeat('x', 201))), '23514', 'feed_book_invalid', 'a title of at most 200');
select throws_ok($$ select public.create_post(gen_random_uuid(), 'book', 'all', null, null, null, '{"status":"reading","title":"X","progress_page":500,"page_count":300}') $$, '23514', 'feed_book_progress_invalid', 'not further than the last page');
select throws_ok($$ select public.create_post(gen_random_uuid(), 'book', 'all', null, null, null, '{"status":"reading","title":"X","page_count":300}') $$, '23514', 'feed_book_progress_invalid', 'a total without a page');
select throws_ok($$ select public.create_post(gen_random_uuid(), 'book', 'all', null, null, null, '{"status":"reading","title":"X","progress_page":0}') $$, '23514', 'feed_book_progress_invalid', 'page 0 is none');
select throws_ok($$ select public.create_post(gen_random_uuid(), 'book', 'all', null, null, null, '{"status":"finished","title":"X","progress_page":5}') $$, '23514', 'feed_book_progress_invalid', 'a page only while reading');
select throws_ok($$ select public.create_post(gen_random_uuid(), 'book', 'all', null, null, null, '{"status":"finished","title":"X","rating":6}') $$, '23514', 'feed_book_rating_invalid', 'five stars at most');
select throws_ok($$ select public.create_post(gen_random_uuid(), 'book', 'all', null, null, null, '{"status":"reading","title":"X","rating":3}') $$, '23514', 'feed_book_rating_invalid', 'stars only for a finished book');
select throws_ok(format($$ select public.create_post(gen_random_uuid(), 'book', 'all', null, null, null, %L) $$, jsonb_build_object('status', 'finished', 'title', 'X', 'verdict', repeat('v', 141))), '23514', 'feed_book_rating_invalid', 'a verdict of at most 140');
select throws_ok($$ select public.create_post(gen_random_uuid(), 'book', 'all', null, null, null, '{"status":"buddy","title":"X","starts_on":"2000-01-01"}') $$, '23514', 'feed_book_date_invalid', 'a start day not long past');
select throws_ok($$ select public.create_post(gen_random_uuid(), 'book', 'all', null, null, null, '{"status":"buddy","title":"X","starts_on":"morgen"}') $$, '23514', 'feed_book_date_invalid', 'a real day');
select throws_ok($$ select public.create_post(gen_random_uuid(), 'book', 'all', null, null, null, '{"status":"reading","title":"X","starts_on":"2099-01-01"}') $$, '23514', 'feed_book_date_invalid', 'a start day only for a buddy read');
select throws_ok($$ select public.create_post(gen_random_uuid(), 'book', 'all', null, null, null, '{"status":"quote","title":"X"}') $$, '23514', 'feed_book_quote_invalid', 'a quote post needs its passage');
select throws_ok(format($$ select public.create_post(gen_random_uuid(), 'book', 'all', null, null, null, %L) $$, jsonb_build_object('status', 'quote', 'title', 'X', 'quote', repeat('q', 401))), '23514', 'feed_book_quote_invalid', 'of at most 400 characters');
select throws_ok($$ select public.create_post(gen_random_uuid(), 'book', 'all', null, null, null, '{"status":"reading","title":"X","quote":"Hallo"}') $$, '23514', 'feed_book_quote_invalid', 'a passage only for a quote post');
select throws_ok($$ select public.create_post(gen_random_uuid(), 'text', 'all', 'Text', null, null, '{"status":"next","title":"X"}') $$, '23514', 'feed_book_invalid', 'another kind carries no book');
select throws_ok($$ select public.create_post(gen_random_uuid(), 'book', 'all', null, '[{"path":"x"}]', null, '{"status":"next","title":"X"}') $$, '23514', 'feed_images_invalid', 'and a book post no photos');
select throws_ok(format($$ select public.create_post(gen_random_uuid(), 'book', 'all', %L, null, null, '{"status":"next","title":"X"}') $$, repeat('w', 2001)), '23514', 'feed_body_too_long', 'her words at most 2000 characters');

-- Idempotent on the client id, like every post.
select public.create_post('11111111-1111-1111-1111-111111111111', 'book', 'all', null, null, null, '{"status":"next","title":"Doppelt"}') as d1 \gset
select is(public.create_post('11111111-1111-1111-1111-111111111111', 'book', 'all', null, null, null, '{"status":"next","title":"Doppelt"}'), :'d1'::uuid, 'a retry returns the first post');
select is((select count(*)::int from public.feed_posts where client_id = '11111111-1111-1111-1111-111111111111'), 1, 'and makes no second post');

-- edit_post changes her words, never the book.
select ok(public.edit_post(:'b1', 'Jetzt bei Seite 400.') is not null, 'she edits her words');
select is(public.feed_post(:'b1') -> 'book' ->> 'progress_page', '320', 'the book stays');
select ok(public.edit_post(:'b_nototal', null) is null, 'words of nothing are the same as none');
select is((select count(*)::int from public.feed_posts where id = :'b1' and edited_at is not null), 1, 'edited_at is set');
reset role;

-- ------------------------------------------------------------- no grant

select tests.act_as(:'berit_id');
select throws_ok($$ select count(*) from public.feed_book_posts $$, '42501', null, 'the books table has no grant');
select throws_ok($$ select count(*) from public.feed_book_joins $$, '42501', null, 'nor the joins table');
select throws_ok(format($$ insert into public.feed_book_joins (post_id, account_id) values (%L, %L) $$, :'b3', :'berit_id'), '42501', null, 'nor can she write a join');
reset role;
set local role anon;
select throws_ok(format($$ select public.join_book_read(%L) $$, :'b3'), '42501', null, 'anon cannot join');
reset role;

-- ---------------------------------------------------------------- visibility

select tests.act_as(:'clara_id');
select throws_ok(format($$ select public.feed_post(%L) $$, :'b2'), 'P0002', 'feed_post_unavailable', 'a friends-only book post is not hers to read');
select is(public.feed_book(:'b2'), null, 'feed_book reads nothing of it');
select is(public.feed_post(:'b1') -> 'book' ->> 'title', 'Der Zauberberg', 'an Alle book post is');
reset role;

-- ------------------------------------------------------------- buddy reads

select tests.act_as(:'berit_id');
select is(public.join_book_read(:'b3') ->> 'joined', 'true', 'Berit joins');
select is(public.join_book_read(:'b3') ->> 'join_count', '1', 'twice is the same');
reset role;
select tests.act_as(:'cora_id');
select public.join_book_read(:'b3');
reset role;
select tests.act_as(:'dora_id');
select public.join_book_read(:'b3');
reset role;
-- All three joined in one transaction: give them the hours they would have had.
update public.feed_book_joins set created_at = now() - interval '3 hours' where post_id = :'b3' and account_id = :'berit_id';
update public.feed_book_joins set created_at = now() - interval '2 hours' where post_id = :'b3' and account_id = :'cora_id';
update public.feed_book_joins set created_at = now() - interval '1 hour' where post_id = :'b3' and account_id = :'dora_id';
select tests.act_as(:'clara_id');
select is(public.feed_post(:'b3') -> 'book' ->> 'join_count', '3', 'three joined');
select is(public.feed_post(:'b3') -> 'book' ->> 'joined', 'false', 'Clara has not');
select is(public.feed_post(:'b3') -> 'book' -> 'joiners' -> 0 ->> 'name', 'Berit', 'the first face is the first to join');
select is(jsonb_array_length(public.feed_post(:'b3') -> 'book' -> 'joiners'), 3, 'at most three faces');
select is(jsonb_array_length(public.feed_book_joiners(:'b3')), 3, 'the list has them all');
select is(public.feed_book_joiners(:'b3') -> 2 ->> 'name', 'Dora', 'in the order they joined');
select is(public.leave_book_read(:'b3') ->> 'join_count', '3', 'leaving without having joined changes nothing');
reset role;

select tests.act_as(:'anna_id');
select throws_ok(format($$ select public.join_book_read(%L) $$, :'b3'), '23514', 'feed_book_own', 'she is the one who reads anyway: no join to her own call');
select throws_ok(format($$ select public.join_book_read(%L) $$, :'b1'), 'P0002', 'feed_post_unavailable', 'no join to a book that is read');
select throws_ok(format($$ select public.feed_book_joiners(%L) $$, :'b1'), 'P0002', 'feed_post_unavailable', 'no list either');
select public.block_member(:'dora_id');
select is(public.feed_post(:'b3') -> 'book' ->> 'join_count', '2', 'Anna blocks Dora: she is gone from the count');
select is(jsonb_array_length(public.feed_book_joiners(:'b3')), 2, 'and from the list');
select is(public.feed_post(:'b3') -> 'book' -> 'joiners' -> 1 ->> 'name', 'Cora', 'and from the faces');
reset role;

select tests.act_as(:'berit_id');
select is(public.leave_book_read(:'b3') ->> 'joined', 'false', 'Berit leaves');
select is(public.leave_book_read(:'b3') ->> 'join_count', '2', 'the count follows (Berit did not block Dora: Cora and Dora remain)');
reset role;

select tests.act_as(:'clara_id');
select throws_ok(format($$ select public.join_book_read(%L) $$, :'b2'), 'P0002', 'feed_post_unavailable', 'nobody joins a post she may not read');
reset role;

-- Hidden by the Orga: nobody joins.
select tests.act_as(:'anna_id');
select public.create_post(gen_random_uuid(), 'book', 'all', null, null, null, '{"status":"buddy","title":"Verborgen"}') as b5 \gset
reset role;
select tests.act_as(:'olga_id');
select public.admin_hide_post(:'b5', 'Test');
reset role;
select tests.act_as(:'berit_id');
select throws_ok(format($$ select public.join_book_read(%L) $$, :'b5'), 'P0002', 'feed_post_unavailable', 'nobody joins a call the Orga hid');
reset role;

-- -------------------------------------------------------------- the Orga

select tests.act_as(:'berit_id');
select public.report_feed_item(:'b4', null, 'spam', null);
reset role;
select matches((select excerpt from public.reports where post_id = :'b4'), '^Effi Briest – Theodor Fontane \(quote\)\n„Ach, Luise.*S\. 299.*\nDer letzte Satz\.$', 'a reported book post''s excerpt is its book, passage and words');
select tests.act_as(:'olga_id');
select matches(public.admin_report((select id from public.reports where post_id = :'b4')) -> 'post' ->> 'body', '^Effi Briest', 'and the Orga reads it as text');
reset role;

-- --------------------------------------------------------------- the export

select tests.act_as(:'anna_id');
select is((select x -> 'book' ->> 'title' from jsonb_array_elements(public.export_my_data() -> 'feed_posts') x where x ->> 'id' = :'b1'), 'Der Zauberberg', 'the author''s export has her book posts');
select is((select x -> 'book' ->> 'joiners' from jsonb_array_elements(public.export_my_data() -> 'feed_posts') x where x ->> 'id' = :'b3'), '2', 'with how many joined (never who)');
select is(public.export_my_data() -> 'feed_book_joins', '[]'::jsonb, 'she joined nothing');
reset role;
select tests.act_as(:'cora_id');
select is(jsonb_array_length(public.export_my_data() -> 'feed_book_joins'), 1, 'Cora''s export lists the call she joined');
select is(public.export_my_data() -> 'feed_book_joins' -> 0 ->> 'book_title', 'Homo faber', 'with the book');
select is(public.export_my_data() -> 'feed_book_joins' -> 0 ->> 'post_author_name', 'Anna', 'and whose call it is');
reset role;

-- ----------------------------------------- the export keeps what earlier migrations gave it
-- export_my_data is rebuilt by several migrations in turn; this one must not drop what the others added: the weekend's
-- name and title (20270405120000), the polls (her poll with its counts, her votes) and the Feed's other lists.
select tests.act_as(:'olga_id');
select public.create_post(gen_random_uuid(), 'poll', 'all', null, null,
  '{"question":"Was lesen wir?","multi":false,"ends_at":null,"options":[{"label":"Emma"},{"label":"Middlemarch"}]}') as guard_poll \gset
reset role;
insert into public.weekends (title, starts_on, ends_on, location, is_active)
values ('Weekend London', '2030-03-01', '2030-03-03', 'London', true) returning id as guard_weekend \gset
insert into public.profile_weekends (profile_id, weekend_id) values (:'olga_id', :'guard_weekend');
select tests.act_as(:'berit_id');
select public.vote(:'guard_poll', array[(select (o ->> 'id')::uuid from jsonb_array_elements(public.feed_poll(:'guard_poll') -> 'options') o where (o ->> 'position')::int = 0)]);
reset role;
select tests.act_as(:'olga_id');
select is((select jsonb_build_object('name', e ->> 'name', 'title', e ->> 'title', 'volume', e -> 'volume')
             from jsonb_array_elements(public.export_my_data() -> 'weekends') e where e ->> 'name' = 'Weekend London'),
  '{"name": "Weekend London", "title": "Weekend London", "volume": null}'::jsonb,
  'the export still carries a weekend with its name and title and no number');
select is((select x -> 'poll' ->> 'question' from jsonb_array_elements(public.export_my_data() -> 'feed_posts') x where x ->> 'kind' = 'poll'),
  'Was lesen wir?', 'and her poll with its question');
select is((select x -> 'poll' -> 'options' -> 0 ->> 'votes' from jsonb_array_elements(public.export_my_data() -> 'feed_posts') x where x ->> 'kind' = 'poll'),
  '1', 'and how many chose each option');
reset role;
select tests.act_as(:'berit_id');
select is((select x ->> 'question' from jsonb_array_elements(public.export_my_data() -> 'feed_poll_votes') x), 'Was lesen wir?', 'a voter''s export still lists her votes');
select ok(public.export_my_data() ?& array['account', 'profile', 'books', 'weekends', 'connections', 'conversations', 'feed_posts', 'feed_reactions', 'feed_comments', 'feed_poll_votes', 'feed_book_joins', 'notification_prefs'],
  'every list the export has had is still in it');
reset role;


-- ------------------------------------- who counts as a joiner: banned, hidden, blocked (feed_book_joins_readable)
select tests.member('Eva') as eva_id \gset
select tests.member('Frieda') as frieda_id \gset
select tests.act_as(:'frieda_id');
select public.create_post(gen_random_uuid(), 'book', 'all', null, null, null, '{"status":"buddy","title":"Wer zählt"}') as b8 \gset
reset role;
select tests.act_as(:'berit_id');
select public.join_book_read(:'b8');
reset role;
select tests.act_as(:'eva_id');
select public.join_book_read(:'b8');
reset role;
select tests.act_as(:'olga_id');
select public.join_book_read(:'b8');
reset role;
select tests.act_as(:'dora_id');
select public.join_book_read(:'b8');
reset role;
-- In the order they joined.
update public.feed_book_joins set created_at = now() - interval '4 hours' where post_id = :'b8' and account_id = :'berit_id';
update public.feed_book_joins set created_at = now() - interval '3 hours' where post_id = :'b8' and account_id = :'eva_id';
update public.feed_book_joins set created_at = now() - interval '2 hours' where post_id = :'b8' and account_id = :'olga_id';
update public.feed_book_joins set created_at = now() - interval '1 hour' where post_id = :'b8' and account_id = :'dora_id';

select tests.act_as(:'clara_id');
select is((public.feed_post(:'b8') -> 'book' ->> 'join_count')::int, 4, 'four joined, and Clara sees all of them');
reset role;

-- Eva is banned, Olga hides her profile (an Orga member may), Clara blocks Dora.
update public.accounts set banned_at = now() where id = :'eva_id';
select tests.act_as(:'olga_id');
select public.set_profile_hidden(true);
reset role;
select tests.act_as(:'clara_id');
select public.block_member(:'dora_id');
select is((public.feed_post(:'b8') -> 'book' ->> 'join_count')::int, 1, 'Clara: a banned, a hidden and a blocked joiner are gone from the count');
select is(public.feed_post(:'b8') -> 'book' -> 'joiners' -> 0 ->> 'name', 'Berit', 'and only Berit is left among the faces');
select is(jsonb_array_length(public.feed_post(:'b8') -> 'book' -> 'joiners'), 1, 'one face');
select is(jsonb_array_length(public.feed_book_joiners(:'b8')), 1, 'and one row in the list');
reset role;
select tests.act_as(:'berit_id');
select is((public.feed_post(:'b8') -> 'book' ->> 'join_count')::int, 2, 'Berit blocked nobody: Dora counts, the banned and the hidden do not');
select is((select string_agg(x ->> 'name', ',' order by x ->> 'joined_at') from jsonb_array_elements(public.feed_book_joiners(:'b8')) x), 'Berit,Dora', 'the list says the same');
reset role;
select tests.act_as(:'olga_id');
select is((public.feed_post(:'b8') -> 'book' ->> 'join_count')::int, 3, 'the hidden admin still sees herself (and Berit and Dora)');
select is((public.feed_post(:'b8') -> 'book' ->> 'joined'), 'true', 'and that she joined');
reset role;
select tests.act_as(:'frieda_id');
select is((public.feed_post(:'b8') -> 'book' ->> 'join_count')::int, 2, 'the author sees Berit and Dora');
reset role;

-- Leaving always works for her own row: Frieda blocks Berit, Berit can no longer read the call and still leaves it.
select tests.act_as(:'frieda_id');
select public.block_member(:'berit_id');
reset role;
select tests.act_as(:'berit_id');
select throws_ok(format($$ select public.feed_post(%L) $$, :'b8'), 'P0002', 'feed_post_unavailable', 'a block hides the call from Berit');
select is(public.leave_book_read(:'b8'), null, 'she can still leave it (nothing to read back)');
reset role;
select is((select count(*)::int from public.feed_book_joins where post_id = :'b8' and account_id = :'berit_id'), 0, 'and her row is gone');

-- The checks of the table itself: what slips past a null in a comparison.
insert into public.feed_posts (author_id, kind, visibility, body, client_id) values (:'frieda_id', 'book', 'all', null, gen_random_uuid()) returning id as c1 \gset
insert into public.feed_posts (author_id, kind, visibility, body, client_id) values (:'frieda_id', 'book', 'all', null, gen_random_uuid()) returning id as c2 \gset
select throws_ok(format($$ insert into public.feed_book_posts (post_id, status, book_title) values (%L, 'quote', 'X') $$, :'c1'), '23514', null, 'the table refuses a quote post without a quote');
select throws_ok(format($$ insert into public.feed_book_posts (post_id, status, book_title, page_count) values (%L, 'reading', 'X', 300) $$, :'c2'), '23514', null, 'and a total without a page');
select lives_ok(format($$ insert into public.feed_book_posts (post_id, status, book_title, progress_page, page_count) values (%L, 'reading', 'X', 12, 300) $$, :'c2'), 'while a page with its total goes in');

-- ----------------------------------------------------------------- deleting

select tests.act_as(:'anna_id');
select public.delete_post(:'b3');
reset role;
select is((select count(*)::int from public.feed_book_posts where post_id = :'b3'), 0, 'a deleted post takes its book with it');
select is((select count(*)::int from public.feed_book_joins where post_id = :'b3'), 0, 'and its joins');

-- A member who goes takes her joins; the call stays.
select tests.act_as(:'clara_id');
select public.create_post(gen_random_uuid(), 'book', 'all', null, null, null, '{"status":"buddy","title":"Zum Gehen"}') as b7 \gset
reset role;
select tests.act_as(:'cora_id');
select public.join_book_read(:'b7');
reset role;
delete from auth.users where id = :'cora_id';
select is((select count(*)::int from public.feed_book_joins where post_id = :'b7'), 0, 'a member who deletes her account takes her joins');
select is((select count(*)::int from public.feed_book_posts where post_id = :'b7'), 1, 'the call stays');

select * from finish();
