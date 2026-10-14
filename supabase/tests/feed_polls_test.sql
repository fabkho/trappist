-- The Feed, wave F4: polls (docs/plans/feed.md):
--   supabase test db
--
-- Shapes (2–6 options, free text or a book, single or multi, an end time); the result is hidden until she voted (the
-- creator always sees it, everybody once the poll is closed); only the creator sees who voted what; a vote is final,
-- only while open, one option on a single-select poll; the lock once the first vote exists; end_poll and the job
-- (closed by time, pushed once); polls are commentable; a block, an Orga-hidden post; the three tables have no grant;
-- reports, export, delete.

begin;
select plan(102);

create schema if not exists tests;

insert into public.invite_codes (code, label, max_uses) values ('FEEDPOLL', 'feed poll tests', 50);

create or replace function tests.member(p_name text)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          lower(p_name) || '-' || v_id || '@example.com',
          jsonb_build_object('terms_accepted', true, 'invite_code', 'FEEDPOLL', 'name', p_name),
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

create or replace function tests.device(p_name text)
returns void language sql as $$
  select public.save_push_subscription('https://push.example.test/' || p_name || '-' || gen_random_uuid(),
                                       repeat('B', 87), repeat('a', 22), 'Testbrowser ' || p_name);
$$;

create or replace function tests.events(p_recipient uuid, p_post uuid)
returns integer language sql security definer as $$
  select count(*)::int from public.push_events where recipient = p_recipient and kind = 'feed_poll_ended' and post_id = p_post;
$$;

-- The options of a poll as the caller sees them: label → count (null counts read as -1).
create or replace function tests.counts(p_post uuid)
returns text language sql as $$
  select string_agg(coalesce(o ->> 'label', o -> 'book' ->> 'title') || '=' || coalesce(o ->> 'count', 'null'), ',' order by (o ->> 'position')::int)
    from jsonb_array_elements(public.feed_poll(p_post) -> 'options') o;
$$;

create or replace function tests.opt(p_post uuid, p_position int)
returns uuid language sql as $$
  select (o ->> 'id')::uuid from jsonb_array_elements(public.feed_poll(p_post) -> 'options') o where (o ->> 'position')::int = p_position;
$$;

grant usage on schema tests to authenticated;
grant execute on all functions in schema tests to authenticated;

-- Anna asks; Berit and Cora are her friends; Clara is nobody's; Dora is a friend who will be blocked; Olga organises.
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
select tests.device('anna');
select public.create_post(gen_random_uuid(), 'poll', 'all', null, null,
  '{"question":"Was lesen wir im Herbst?","multi":false,"ends_at":null,"options":[{"label":"Emma"},{"label":"Middlemarch"},{"title":"Stolz und Vorurteil","author":"Jane Austen","cover":"books/0123456789abcdef0123456789abcdef.jpg"}]}') as p1 \gset
select is((select kind from public.feed_posts where id = :'p1'), 'poll', 'a poll is a post of kind poll');
select is((select body from public.feed_posts where id = :'p1'), null, 'with no body: the question lives in the poll');
select is(public.feed_post(:'p1') -> 'poll' ->> 'question', 'Was lesen wir im Herbst?', 'feed_post carries the poll');
select is(jsonb_array_length(public.feed_post(:'p1') -> 'poll' -> 'options'), 3, 'with its options');
select is(public.feed_post(:'p1') -> 'poll' -> 'options' -> 2 -> 'book' ->> 'cover', 'books/0123456789abcdef0123456789abcdef.jpg',
  'a book option carries its cover');
select is(public.feed_post(:'p1') -> 'poll' -> 'options' -> 0 -> 'book' ->> 'title', null, 'a free-text option is no book');
select is(public.feed_poll(:'p1') ->> 'multi', 'false', 'single select');

select throws_ok($$ select public.create_post(gen_random_uuid(), 'poll', 'all', null, null, '{"question":"Nur eine?","options":[{"label":"A"}]}') $$,
  '23514', 'feed_poll_options_invalid', 'one option is too few');
select throws_ok($$ select public.create_post(gen_random_uuid(), 'poll', 'all', null, null,
  '{"question":"Zu viele?","options":[{"label":"1"},{"label":"2"},{"label":"3"},{"label":"4"},{"label":"5"},{"label":"6"},{"label":"7"}]}') $$,
  '23514', 'feed_poll_options_invalid', 'seven are too many');
select lives_ok($$ select public.create_post(gen_random_uuid(), 'poll', 'all', null, null,
  '{"question":"Sechs?","options":[{"label":"1"},{"label":"2"},{"label":"3"},{"label":"4"},{"label":"5"},{"label":"6"}]}') $$,
  'six are fine');
select throws_ok($$ select public.create_post(gen_random_uuid(), 'poll', 'all', null, null, '{"question":"  ","options":[{"label":"A"},{"label":"B"}]}') $$,
  '23514', 'feed_poll_question_invalid', 'an empty question is refused');
select throws_ok(format($$ select public.create_post(gen_random_uuid(), 'poll', 'all', null, null, %L) $$,
  json_build_object('question', repeat('x', 301), 'options', json_build_array(json_build_object('label', 'A'), json_build_object('label', 'B')))::text),
  '23514', 'feed_poll_question_invalid', 'so is one of 301 characters');
select throws_ok($$ select public.create_post(gen_random_uuid(), 'poll', 'all', null, null, '{"question":"Gleich?","options":[{"label":"Emma"},{"label":" emma "}]}') $$,
  '23514', 'feed_poll_options_invalid', 'two options alike are refused');
select throws_ok($$ select public.create_post(gen_random_uuid(), 'poll', 'all', null, null, '{"question":"Beides?","options":[{"label":"A","title":"B"},{"label":"C"}]}') $$,
  '23514', 'feed_poll_options_invalid', 'an option is a label or a book, not both');
select throws_ok($$ select public.create_post(gen_random_uuid(), 'poll', 'all', null, null, '{"question":"Cover?","options":[{"title":"B","cover":"https://evil.example/c.jpg"},{"label":"C"}]}') $$,
  '23514', 'feed_poll_options_invalid', 'a cover is a path in our bucket only');
select throws_ok($$ select public.create_post(gen_random_uuid(), 'poll', 'all', null, null, '{"question":"Bald?","ends_at":"2000-01-01T00:00:00Z","options":[{"label":"A"},{"label":"B"}]}') $$,
  '23514', 'feed_poll_end_invalid', 'an end time in the past is refused');
select throws_ok(format($$ select public.create_post(gen_random_uuid(), 'poll', 'all', null, null, %L) $$,
  json_build_object('question', 'Zu bald?', 'ends_at', now() + interval '2 minutes', 'options', json_build_array(json_build_object('label', 'A'), json_build_object('label', 'B')))::text),
  '23514', 'feed_poll_end_invalid', 'so is one within 5 minutes');
select throws_ok(format($$ select public.create_post(gen_random_uuid(), 'poll', 'all', null, null, %L) $$,
  json_build_object('question', 'Zu spät?', 'ends_at', now() + interval '31 days', 'options', json_build_array(json_build_object('label', 'A'), json_build_object('label', 'B')))::text),
  '23514', 'feed_poll_end_invalid', 'and one beyond 30 days');
select throws_ok($$ select public.create_post(gen_random_uuid(), 'poll', 'all', 'Text', null, null) $$,
  '23514', 'feed_poll_invalid', 'a poll needs its poll');
select throws_ok($$ select public.create_post(gen_random_uuid(), 'text', 'all', 'Text', null, '{"question":"x","options":[{"label":"A"},{"label":"B"}]}') $$,
  '23514', 'feed_poll_invalid', 'and a text post takes none');
select throws_ok(format($$ select public.edit_post(%L, 'Neuer Text') $$, :'p1'), '23514', 'feed_kind_invalid',
  'edit_post has no text to change on a poll');
reset role;

-- ------------------------------------------------------- the result gate

-- Anna as the creator sees the counts (all zero); Berit, who has not voted, sees none.
select tests.act_as(:'anna_id');
select is(tests.counts(:'p1'), 'Emma=0,Middlemarch=0,Stolz und Vorurteil=0', 'the creator sees the (empty) result at once');
select is(public.feed_poll(:'p1') ->> 'locked', 'false', 'and that nobody voted yet');
reset role;
select tests.act_as(:'berit_id');
select tests.device('berit');
select is(tests.counts(:'p1'), 'Emma=null,Middlemarch=null,Stolz und Vorurteil=null', 'before she voted the counts are not sent');
select is(public.feed_poll(:'p1') ->> 'results', 'false', 'results = false');
select is(public.feed_poll(:'p1') ->> 'voters', null, 'and not even the number of voters');
select is(public.feed_poll(:'p1') ->> 'locked', null, 'locked is the creator''s to know');

select throws_ok(format($$ select public.vote(%L, '{}') $$, :'p1'), '23514', 'feed_poll_choice', 'a vote needs an option');
select throws_ok(format($$ select public.vote(%L, array[tests.opt(%L, 0), tests.opt(%L, 1)]) $$, :'p1', :'p1', :'p1'), '23514', 'feed_poll_single',
  'a single-select poll takes exactly one');
select throws_ok(format($$ select public.vote(%L, array[gen_random_uuid()]) $$, :'p1'), '23514', 'feed_poll_choice', 'an option of nowhere is refused');
select tests.opt(:'p1', 1) as berit_option \gset
select is(public.vote(:'p1', array[:'berit_option'::uuid]) ->> 'voted', 'true', 'Berit votes');
select is(tests.counts(:'p1'), 'Emma=0,Middlemarch=1,Stolz und Vorurteil=0', 'and now sees the result');
select is(public.feed_poll(:'p1') ->> 'my_options', format('["%s"]', :'berit_option'), 'with her own choice');
select is(public.feed_poll(:'p1') ->> 'voters', '1', 'and how many voted');
select throws_ok(format($$ select public.vote(%L, array[%L::uuid]) $$, :'p1', :'berit_option'), '23514', 'feed_poll_voted', 'a vote is final: no second one');
select throws_ok(format($$ select public.vote(%L, array[tests.opt(%L, 0)]) $$, :'p1', :'p1'), '23514', 'feed_poll_voted', 'not even for another option');
reset role;

-- Clara has not voted: still no counts, though Berit did. She may not vote on a friends-only post either.
select tests.act_as(:'clara_id');
select is(tests.counts(:'p1'), 'Emma=null,Middlemarch=null,Stolz und Vorurteil=null', 'another member who has not voted still sees none');
reset role;

-- The tables are nobody's to read.
select tests.act_as(:'berit_id');
select throws_ok($$ select count(*) from public.feed_poll_votes $$, '42501', null, 'the votes table has no grant');
select throws_ok($$ select count(*) from public.feed_polls $$, '42501', null, 'nor the polls table');
select throws_ok($$ select count(*) from public.feed_poll_options $$, '42501', null, 'nor the options');
select throws_ok(format($$ insert into public.feed_poll_votes (option_id, post_id, voter_id) values (gen_random_uuid(), %L, %L) $$, :'p1', :'berit_id'), '42501', null,
  'and nobody writes a vote around vote()');
reset role;
set local role anon;
select throws_ok(format($$ select public.vote(%L, array[gen_random_uuid()]) $$, :'p1'), '42501', null, 'anon cannot vote');
reset role;

-- --------------------------------------------------------------- who voted

select tests.act_as(:'cora_id');
select public.vote(:'p1', array[tests.opt(:'p1', 1)]);
reset role;
select tests.act_as(:'berit_id');
select throws_ok(format($$ select public.feed_poll_voters(%L) $$, :'p1'), '42501', 'feed_poll_not_author', 'a voter does not see who voted what');
select is(tests.counts(:'p1'), 'Emma=0,Middlemarch=2,Stolz und Vorurteil=0', 'only the counts');
reset role;
update public.feed_poll_votes set created_at = now() - interval '1 hour' where post_id = :'p1' and voter_id = :'berit_id';
select tests.act_as(:'anna_id');
select is(jsonb_array_length(public.feed_poll_voters(:'p1')), 3, 'the creator reads every option, with its voters');
select is((select count(*)::int from jsonb_array_elements(public.feed_poll_voters(:'p1') -> 1 -> 'voters')), 2, 'two voted for the second');
select is(public.feed_poll_voters(:'p1') -> 1 -> 'voters' -> 0 ->> 'name', 'Berit', 'Berit first, in the order they voted');
select is(public.feed_poll_voters(:'p1') -> 0 -> 'voters', '[]'::jsonb, 'an option nobody chose has none');
select is(public.feed_poll(:'p1') ->> 'locked', 'true', 'the creator is told the poll is locked now');
reset role;
select tests.act_as(:'clara_id');
select throws_ok(format($$ select public.feed_poll_voters(%L) $$, :'p1'), '42501', 'feed_poll_not_author', 'a stranger neither');
reset role;

-- -------------------------------------------------------------------- locked

select throws_ok(format($$ update public.feed_poll_options set label = 'Anders' where id = %L $$, :'berit_option'), '23514', 'feed_poll_locked',
  'an option cannot be changed once a vote exists');
select throws_ok(format($$ delete from public.feed_poll_options where post_id = %L and position = 0 $$, :'p1'), '23514', 'feed_poll_locked', 'nor removed');
select throws_ok(format($$ insert into public.feed_poll_options (post_id, position, label) values (%L, 5, 'Neu') $$, :'p1'), '23514', 'feed_poll_locked', 'nor one added');
select throws_ok(format($$ update public.feed_polls set question = 'Anders?' where post_id = %L $$, :'p1'), '23514', 'feed_poll_locked', 'the question is locked');
select throws_ok(format($$ update public.feed_polls set multi = true where post_id = %L $$, :'p1'), '23514', 'feed_poll_locked', 'single/multi too');
select tests.act_as(:'anna_id');
select throws_ok(format($$ select public.edit_poll(%L, 'Neue Frage?', null) $$, :'p1'), '23514', 'feed_poll_locked', 'edit_poll: the question stays');
select isnt(public.edit_poll(:'p1', 'Was lesen wir im Herbst?', now() + interval '2 days') ->> 'ends_at', null,
  'a first end time is earlier than „never“: allowed even after a vote');
reset role;

-- ------------------------------------------------------------- end by hand

select tests.act_as(:'dora_id');
select tests.device('dora');
select tests.opt(:'p1', 0) as dora_option \gset
select public.vote(:'p1', array[:'dora_option'::uuid]);
reset role;
select tests.act_as(:'berit_id');
select throws_ok(format($$ select public.end_poll(%L) $$, :'p1'), 'P0002', 'feed_post_unavailable', 'only the creator ends a poll');
reset role;
select tests.act_as(:'anna_id');
select is(public.end_poll(:'p1') ->> 'closed', 'true', 'the creator ends her poll');
select throws_ok(format($$ select public.end_poll(%L) $$, :'p1'), '23514', 'feed_poll_closed', 'once');
reset role;
select is(tests.events(:'berit_id', :'p1'), 1, 'the voters hear of it');
select is(tests.events(:'dora_id', :'p1'), 1, 'all of them');
select is(tests.events(:'anna_id', :'p1'), 0, 'the creator who ended it herself does not');
select tests.act_as(:'clara_id');
select throws_ok(format($$ select public.vote(%L, array[tests.opt(%L, 0)]) $$, :'p1', :'p1'), '23514', 'feed_poll_closed', 'a closed poll takes no vote');
select is(tests.counts(:'p1'), 'Emma=1,Middlemarch=2,Stolz und Vorurteil=0', 'and shows its result to everybody, voted or not');
reset role;

-- ----------------------------------------------- multi select, end time, job

select tests.act_as(:'anna_id');
select public.create_post(gen_random_uuid(), 'poll', 'friends', null, null,
  format('{"question":"Welche zwei?","multi":true,"ends_at":%s,"options":[{"label":"A"},{"label":"B"},{"label":"C"}]}', to_json((now() + interval '1 day')::text)::text)::jsonb) as p2 \gset
select is(public.feed_poll(:'p2') ->> 'multi', 'true', 'a multi-select poll');
select is(public.feed_poll(:'p2') ->> 'closed', 'false', 'open until its end time');
reset role;
select tests.act_as(:'clara_id');
select throws_ok(format($$ select public.vote(%L, array[gen_random_uuid()]) $$, :'p2'), 'P0002', 'feed_post_unavailable', 'a friends-only poll is not hers to see or vote on');
select is(public.feed_poll(:'p2'), null, 'feed_poll is null for it');
reset role;
select tests.act_as(:'anna_id');
-- before any vote, the question and the end time may change
select is(public.edit_poll(:'p2', 'Welche zwei Bücher?', now() + interval '2 days') ->> 'question', 'Welche zwei Bücher?', 'before a vote the creator edits the question');
select isnt((select edited_at from public.feed_posts where id = :'p2'), null, 'which counts as „bearbeitet“');
select throws_ok(format($$ select public.edit_poll(%L, 'x', now() - interval '1 hour') $$, :'p2'), '23514', 'feed_poll_end_invalid', 'an end time in the past is refused');
reset role;
select tests.act_as(:'berit_id');
select tests.opt(:'p2', 0) as a \gset
select tests.opt(:'p2', 2) as c \gset
select public.vote(:'p2', array[:'a'::uuid, :'c'::uuid]);
select is(tests.counts(:'p2'), 'A=1,B=0,C=1', 'one vote for two options on a multi-select poll');
select is(public.feed_poll(:'p2') ->> 'voters', '1', 'counts as one voter');
reset role;
select tests.act_as(:'cora_id');
select throws_ok(format($$ select public.vote(%L, array[%L::uuid, %L::uuid]) $$, :'p2', :'a', :'a'), '23514', 'feed_poll_choice', 'the same option twice is refused');
reset role;
select tests.act_as(:'anna_id');
select is(public.edit_poll(:'p2', 'Welche zwei Bücher?', now() + interval '1 day') ->> 'closed', 'false', 'once a vote exists the end time may come earlier');
select throws_ok(format($$ select public.edit_poll(%L, 'Welche zwei Bücher?', now() + interval '3 days') $$, :'p2'), '23514', 'feed_poll_locked', 'but not later');
select throws_ok(format($$ select public.edit_poll(%L, 'Welche zwei Bücher?', null) $$, :'p2'), '23514', 'feed_poll_locked', 'nor removed');
reset role;

-- its end time comes: closed at once for every read and vote, the job pushes once
update public.feed_polls set ends_at = now() - interval '1 minute' where post_id = :'p2';
select tests.act_as(:'cora_id');
select is(public.feed_poll(:'p2') ->> 'closed', 'true', 'a poll past its end time reads closed before the job ran');
select is(tests.counts(:'p2'), 'A=1,B=0,C=1', 'and everybody sees the result');
select throws_ok(format($$ select public.vote(%L, array[%L::uuid]) $$, :'p2', :'a'), '23514', 'feed_poll_closed', 'nobody votes on it any more');
reset role;
select is(public.feed_polls_close(), 1, 'the job closes it');
select is((select closed_at from public.feed_polls where post_id = :'p2'), (select ends_at from public.feed_polls where post_id = :'p2'), 'at the time it ended');
select is(tests.events(:'berit_id', :'p2'), 1, 'the voter hears of it');
select is(tests.events(:'anna_id', :'p2'), 1, 'and the creator, since nobody ended it for her');
select is(public.feed_polls_close(), 0, 'a second run finds nothing');
select is(tests.events(:'berit_id', :'p2'), 1, 'and sends nothing twice');

-- ----------------------------------------------------- commentable, hidden

select tests.act_as(:'berit_id');
select public.add_comment(:'p2', null, 'Ich nehme A und C!', gen_random_uuid()) as pc \gset
select is(jsonb_array_length(public.feed_comments(:'p2')), 1, 'a poll is commentable like every post');
select is(public.feed_post(:'p2') ->> 'comment_count', '1', 'and counts them');
reset role;

select tests.act_as(:'anna_id');
select public.create_post(gen_random_uuid(), 'poll', 'all', null, null, '{"question":"Und noch eine?","options":[{"label":"Ja"},{"label":"Nein"}]}') as p3 \gset
reset role;
select tests.act_as(:'olga_id');
select public.admin_hide_post(:'p3', 'Test');
reset role;
select tests.act_as(:'berit_id');
select throws_ok(format($$ select public.vote(%L, array[tests.opt(%L, 0)]) $$, :'p3', :'p3'), 'P0002', 'feed_post_unavailable', 'nobody votes on a poll the Orga hid');
reset role;
select tests.act_as(:'anna_id');
select tests.opt(:'p3', 0) as p3_yes \gset
reset role;

-- ----------------------------------------------------------------- a block

select tests.act_as(:'anna_id');
select public.create_post(gen_random_uuid(), 'poll', 'all', null, null, '{"question":"Blockiert?","options":[{"label":"Ja"},{"label":"Nein"}]}') as p4 \gset
reset role;
select tests.act_as(:'dora_id');
select public.vote(:'p4', array[tests.opt(:'p4', 0)]);
reset role;
select tests.act_as(:'berit_id');
select public.vote(:'p4', array[tests.opt(:'p4', 0)]);
reset role;
select tests.act_as(:'anna_id');
select is(tests.counts(:'p4'), 'Ja=2,Nein=0', 'two voted');
select public.block_member(:'dora_id');
select is(tests.counts(:'p4'), 'Ja=1,Nein=0', 'the creator blocks one: her vote is gone for her, from the count');
select is((select count(*)::int from jsonb_array_elements(public.feed_poll_voters(:'p4') -> 0 -> 'voters')), 1, 'and from the voter list');
reset role;
select tests.act_as(:'clara_id');
select public.vote(:'p4', array[tests.opt(:'p4', 1)]);
select is(tests.counts(:'p4'), 'Ja=2,Nein=1', 'a third member still counts both');
reset role;

-- -------------------------------------------------------------- the Orga

select tests.act_as(:'berit_id');
select public.report_feed_item(:'p2', null, 'spam', null);
reset role;
select matches((select excerpt from public.reports where post_id = :'p2'), '^Welche zwei Bücher\?.*· A', 'a reported poll''s excerpt is its question and options');
select tests.act_as(:'olga_id');
select matches(public.admin_report((select id from public.reports where post_id = :'p2')) -> 'post' ->> 'body', '^Welche zwei Bücher\?.*· C$', 'and the Orga reads it as text');
reset role;

-- --------------------------------------------------------------- the export

select tests.act_as(:'berit_id');
select is(jsonb_array_length(public.export_my_data() -> 'feed_poll_votes'), 4, 'Berit''s export lists her votes (an option each: three polls, one of them with two)');
select is((select x ->> 'option' from jsonb_array_elements(public.export_my_data() -> 'feed_poll_votes') x where x ->> 'question' = 'Was lesen wir im Herbst?'), 'Middlemarch', 'with the question and the option');
reset role;
select tests.act_as(:'anna_id');
select is((select x -> 'poll' -> 'options' -> 1 ->> 'votes' from jsonb_array_elements(public.export_my_data() -> 'feed_posts') x where x -> 'poll' ->> 'question' = 'Was lesen wir im Herbst?'), '2', 'the creator''s export has the counts of her poll');
select is(public.export_my_data() -> 'feed_poll_votes', '[]'::jsonb, 'but never who voted');
reset role;

-- ----------------------------------------------------------------- deleting

select tests.act_as(:'anna_id');
select public.delete_post(:'p1');
reset role;
select is((select count(*)::int from public.feed_poll_votes where post_id = :'p1'), 0, 'a deleted poll takes its votes and options with it');
select is((select count(*)::int from public.feed_poll_options where post_id = :'p1'), 0, 'and its options');

select * from finish();
rollback;
