-- Data export (#21):
--   supabase test db
--
-- As real members: export_my_data() is one JSON document with her own rows
-- (account facts, profile with her second place, books, weekends with how
-- each one reads, connections with the other member's name, her conversations
-- with their messages, her phone, her blocks, her notification settings, her
-- polls, her groups with what she wrote and reacted to there) and nothing of anybody else's private
-- data: no other member's number (not even one shared with her), no address,
-- no reports. A decline stays hidden from the member who asked.

begin;
select plan(59);

create schema if not exists tests;

insert into public.invite_codes (code, label, max_uses) values ('EXPORT', 'Exportwochenende', 50);
create or replace function tests.signup(p_email text, p_meta jsonb)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          p_email, '{"terms_accepted":true}'::jsonb || p_meta, now(), now(), now());
  return v_id;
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


insert into public.weekends (id, title, starts_on, ends_on, location, volume)
  values ('e8e8e8e8-0000-4000-8000-000000000001', '', '2026-05-01', '2026-05-03', 'Eifel', 9301);

create or replace function tests.member(p_name text)
returns uuid language plpgsql as $$
declare v_id uuid;
begin
  v_id := tests.signup(lower(p_name) || '-' || gen_random_uuid() || '@example.com',
                       jsonb_build_object('name', p_name, 'invite_code', 'EXPORT'));
  update public.profiles
     set birth_date = '1985-06-15', city = 'Leipzig', lat = 51.3397, lng = 12.3731, genres = array['lyrik'],
         bio = 'Liest ' || p_name
   where id = v_id;
  insert into public.profile_weekends (profile_id, weekend_id)
    values (v_id, 'e8e8e8e8-0000-4000-8000-000000000001');
  insert into public.books (profile_id, kind, position, title, author) values (v_id, 'top', 1, 'Emma', 'Jane Austen');
  update public.profiles set completed_at = now() where id = v_id;
  return v_id;
end;
$$;

select tests.member('Ana')  as ana_id \gset
-- Ana lives in two places: the export must carry the second one beside the first (city2/lat2/lng2, #265).
update public.profiles set city2 = 'Weitstadt', lat2 = 47.996, lng2 = 7.8494 where id = :'ana_id';
select tests.member('Bea')  as bea_id \gset
select tests.member('Cleo') as cleo_id \gset
select tests.member('Dora') as dora_id \gset
select tests.member('Eva')  as eva_id \gset
select email as bea_email from auth.users where id = :'bea_id' \gset
select email as ana_email from auth.users where id = :'ana_id' \gset
grant usage on schema tests to authenticated;

-- Ana and Bea talk and both share their numbers; Cleo asked Ana, who declined;
-- Ana asked Dora, who declined; Ana blocked Eva; reports both ways.
select tests.act_as(:'ana_id');
select public.request_connection(:'bea_id') as ab_conn \gset
select public.request_connection(:'dora_id') as ad_conn \gset
select public.set_phone('0151 11111111');
select public.set_notification_prefs(p_messages => false);
select public.save_push_subscription('https://push.example.test/ana-device-export', repeat('B', 87), repeat('a', 22),
  'Mozilla/5.0 (iPhone) Testgerät');
select tests.act_as(:'bea_id');
select public.respond_connection(:'ab_conn', true);
select public.conversation_with(:'ana_id') as ab_conv \gset
select public.set_phone('0170 2222222');
select public.send_message(:'ab_conv', 'Hallo Ana', gen_random_uuid());
select public.share_phone(:'ab_conv', gen_random_uuid());
select public.report_member(:'ana_id', 'spam', 'Bericht über Ana');
select tests.act_as(:'cleo_id');
select public.request_connection(:'ana_id') as ca_conn \gset
select tests.act_as(:'dora_id');
select public.respond_connection(:'ad_conn', false);
select tests.act_as(:'ana_id');
select public.respond_connection(:'ca_conn', false);
select public.send_message(:'ab_conv', 'Hallo Bea', gen_random_uuid());
select public.share_phone(:'ab_conv', gen_random_uuid());
select public.block_member(:'eva_id');
select public.report_member(:'bea_id', 'sonstiges', 'Bericht über Bea');

-- A poll of Ana's that Bea votes in: the export carries the poll keys (the question, every option and
-- how many chose it, never who) even when a later migration rebuilds export_my_data() for a new field —
-- exactly what was lost in #265.
select public.create_post(gen_random_uuid(), 'poll', 'all', null, null,
  '{"question":"Was lesen wir im Herbst?","multi":false,"options":[{"label":"Emma"},{"label":"Middlemarch"}]}') as ana_poll \gset
reset role;
select id as ana_poll_option from public.feed_poll_options where post_id = :'ana_poll' and position = 1 \gset
select tests.act_as(:'bea_id');
select public.vote(:'ana_poll', array[:'ana_poll_option']::uuid[]);
select tests.act_as(:'ana_id');

-- Two groups of Ana's with Bea and Fia: in one she writes and reacts, in the other she writes and leaves.
reset role;
select tests.member('Fia') as fia_id \gset
select set_config('request.jwt.claims', '', true);
insert into public.connections (requester_id, addressee_id, status, responded_at) values (:'ana_id', :'fia_id', 'accepted', now());
select tests.act_as(:'ana_id');
select public.create_group('Leserunde', array[:'bea_id', :'fia_id']::uuid[], gen_random_uuid()) as grp1 \gset
select (public.send_message(:'grp1', 'Mein Wort', gen_random_uuid())).id as ana_gtext \gset
select tests.act_as(:'bea_id');
select (public.send_message(:'grp1', 'Beas Wort', gen_random_uuid())).id as bea_gtext \gset
select tests.act_as(:'ana_id');
insert into public.message_reactions (message_id, account_id, emoji) values (:'bea_gtext', :'ana_id', '❤️');
select public.create_group('Kurzbesuch', array[:'bea_id', :'fia_id']::uuid[], gen_random_uuid()) as grp2 \gset
select public.send_message(:'grp2', 'Ich gehe wieder', gen_random_uuid());
select public.leave_group(:'grp2');

-- --------------------------------------------------------------- her export

select ok(not has_function_privilege('anon', 'public.export_my_data()', 'execute'), 'a visitor exports nothing');

select public.export_my_data() as ana_export \gset

select is((:'ana_export'::jsonb) ->> 'format', 'trappist-export-1', 'a versioned format');
select is((:'ana_export'::jsonb) #>> '{account,email}', :'ana_email',
  'her address');
select is((:'ana_export'::jsonb) #>> '{account,role}', 'member', 'her role');
select is((:'ana_export'::jsonb) #>> '{account,invite,code}', 'EXPORT', 'the invite she came in on');
select isnt((:'ana_export'::jsonb) #>> '{account,terms_accepted_at}', null, 'when she gave her consent');
select is((:'ana_export'::jsonb) #>> '{profile,name}', 'Ana', 'her profile');
select is((:'ana_export'::jsonb) #>> '{profile,city2}', 'Weitstadt', 'her second place, as she named it');
select isnt((:'ana_export'::jsonb) #>> '{profile,lat2}', null, 'with its own jittered point');
select isnt((:'ana_export'::jsonb) #>> '{profile,lng2}', null, 'both coordinates, never just one');
select is((:'ana_export'::jsonb) #>> '{profile,bio}', 'Liest Ana', 'all of it');
select is((:'ana_export'::jsonb) -> 'books', jsonb_build_array(jsonb_build_object(
    'kind', 'top', 'position', 1, 'title', 'Emma', 'author', 'Jane Austen', 'cover', null, 'isbn', null, 'blurb', null,
    'created_at', (:'ana_export'::jsonb) #> '{books,0,created_at}',
    'updated_at', (:'ana_export'::jsonb) #> '{books,0,updated_at}')), 'her books');
select is((:'ana_export'::jsonb) #>> '{weekends,0,title}', 'Volume 9301', 'her weekends, named „Volume N“ (no title of their own)');
select is(((:'ana_export'::jsonb) #>> '{weekends,0,volume}')::integer,
  9301, 'and by the volume the members know them by');
select is((:'ana_export'::jsonb) #>> '{weekends,0,name}', 'Volume 9301', 'and as it reads (public.weekend_name)');
select is(
  (select jsonb_object_agg(e ->> 'member_name', e ->> 'state') from jsonb_array_elements((:'ana_export'::jsonb) -> 'connections') e),
  jsonb_build_object('Bea', 'connected', 'Cleo', 'declined', 'Dora', 'requested', 'Fia', 'connected'),
  'connections by the other member''s name: the one she declined says so, the one that declined her stays requested');
select is(
  (select array_agg(row(m ->> 'from_me', m ->> 'kind', m ->> 'body')::text order by m ->> 'created_at')
     from jsonb_array_elements((:'ana_export'::jsonb) #> '{conversations,0,messages}') m),
  array[row('false', 'system', 'connected')::text, row('false', 'text', 'Hallo Ana')::text,
        row('false', 'phone_share', null)::text, row('true', 'text', 'Hallo Bea')::text,
        row('true', 'phone_share', '+4915111111111')::text],
  'her conversation with every message; the number Bea shared is not in it, hers is');
select is((:'ana_export'::jsonb) #>> '{conversations,0,member_name}', 'Bea', 'named by who it is with');
select is((:'ana_export'::jsonb) ->> 'phone', '+4915111111111', 'her own stored number');
select is((:'ana_export'::jsonb) #>> '{blocks,0,member_name}', 'Eva', 'whom she blocked');
select is((:'ana_export'::jsonb) #>> '{notification_prefs,messages}', 'false', 'her notification settings');
select is((select array_agg(k order by k) from jsonb_object_keys((:'ana_export'::jsonb) #> '{push_devices,0}') k)
          || ((:'ana_export'::jsonb) #>> '{push_devices,0,user_agent}'),
  array['created_at', 'last_used_at', 'user_agent', 'Mozilla/5.0 (iPhone) Testgerät'],
  'the devices she gets push notifications on: when, which browser');
select ok(position('ana-device-export' in :'ana_export') = 0, 'never the address at the push service, nor its keys');

-- Her poll stands in her Feed posts, with the question and the votes per answer (never who).
select is((:'ana_export'::jsonb) #>> '{feed_posts,0,poll,question}', 'Was lesen wir im Herbst?',
  'her poll in her Feed posts: the question');
select is((:'ana_export'::jsonb) #>> '{feed_posts,0,poll,options,1,votes}', '1',
  'with every option and how many chose it');
select is((:'ana_export'::jsonb) -> 'feed_poll_votes', '[]'::jsonb,
  'and the key for her own votes, empty because she did not vote');

-- Her groups: her membership, what she wrote there, her reactions; never what the others wrote.
select is(jsonb_array_length((:'ana_export'::jsonb) -> 'groups'), 2, 'two groups, the one she left too');
select is((:'ana_export'::jsonb) #>> '{groups,0,title}', 'Leserunde', 'the first by her joining');
select is(
  (select row(g ->> 'role', g ->> 'created_by_me', g ->> 'history', g ->> 'left_at', g ->> 'left_reason')::text
     from jsonb_array_elements((:'ana_export'::jsonb) -> 'groups') g where g ->> 'title' = 'Leserunde'),
  row('admin', 'true', 'since_join', null, null)::text, 'her role, that she made it, how much history, and that she is in');
select is(
  (select array_agg(m ->> 'body') from jsonb_array_elements((:'ana_export'::jsonb) #> '{groups,0,messages}') m),
  array['Mein Wort'], 'what she wrote there, not the system lines and not what Bea wrote');
select ok(position('Beas Wort' in :'ana_export') = 0, 'Bea''s words are in no entry');
select is((:'ana_export'::jsonb) #>> '{groups,0,reactions,0,emoji}', '❤️', 'her reaction there');
select is((:'ana_export'::jsonb) #>> '{groups,0,reactions,0,message_from_me}', 'false', 'on a message of somebody else');
select is(
  (select row(g ->> 'left_reason', g ->> 'left_at' is not null)::text
     from jsonb_array_elements((:'ana_export'::jsonb) -> 'groups') g where g ->> 'title' = 'Kurzbesuch'),
  row('left', true)::text, 'a group she left says when and that she left');
select is(
  (select array_agg(m ->> 'body') from jsonb_array_elements((:'ana_export'::jsonb) #> '{groups,1,messages}') m),
  array['Ich gehe wieder'], 'and her words in it stay in her export');
select is((:'ana_export'::jsonb) -> 'reactions', '[]'::jsonb, 'the reactions of the 1:1 conversations are not mixed with the groups''');

select ok(position('+491702222222' in :'ana_export') = 0, 'Bea''s number appears nowhere');
select ok(position(:'bea_email' in :'ana_export') = 0, 'nor Bea''s address');
select ok(position('Bericht' in :'ana_export') = 0, 'nor any report, hers or about her');
select ok(not ((:'ana_export'::jsonb) ? 'reports'), 'there is no reports section');

-- -------------------------------------------------------- the other sides

select tests.act_as(:'bea_id');
select is(public.export_my_data() ->> 'phone', '+491702222222', 'Bea''s own export has her number');
select is((select v ->> 'option' from jsonb_array_elements(public.export_my_data() -> 'feed_poll_votes') v),
  'Middlemarch', 'and the vote she cast, with the option she chose (never with whose it was)');
select ok(position('+4915111111111' in public.export_my_data()::text) = 0,
  'Ana''s number is not in Bea''s export either');
select is((select g ->> 'role' from jsonb_array_elements(public.export_my_data() -> 'groups') g where g ->> 'title' = 'Leserunde'), 'member',
  'Bea''s export has her membership');
select is((select array_agg(m ->> 'body') from jsonb_array_elements(public.export_my_data() #> '{groups,0,messages}') m), array['Beas Wort'],
  'and her own words, not Ana''s');
select ok(position('Mein Wort' in public.export_my_data()::text) = 0, 'Ana''s words are not in it');
select tests.act_as(:'dora_id');
select is((select e ->> 'state' from jsonb_array_elements(public.export_my_data() -> 'connections') e
            where e ->> 'member_name' = 'Ana'), 'declined', 'Dora''s export says she declined Ana');
select tests.act_as(:'eva_id');
select is(jsonb_array_length(public.export_my_data() -> 'blocks'), 0, 'Eva''s export shows no block against her');
select is(public.export_my_data() -> 'groups', '[]'::jsonb, 'and no group: she is in none');

-- ------------------------------------------- buddy reads (G11): her chapter comments and her markers

select tests.act_as(:'ana_id');
select public.create_buddy_read(:'grp1', '{"title":"Middlemarch","author":"George Eliot"}', gen_random_uuid()) as br \gset
select public.set_buddy_chapters(:'br', 'count', 3);
select (e ->> 'id') as ch2 from jsonb_array_elements(public.buddy_read(:'br') -> 'chapters') e where e ->> 'position' = '2' \gset
select public.send_message(:'grp1', 'Zum zweiten Kapitel', gen_random_uuid(), p_chapter => :'ch2'::uuid, p_spoiler => true);
select public.set_buddy_mark(:'br', 2);
select tests.act_as(:'bea_id');
select public.send_message(:'grp1', 'Beas Kapitelwort', gen_random_uuid(), p_chapter => :'ch2'::uuid);
select tests.act_as(:'ana_id');
select public.mark_read(:'grp1', null, :'ch2'::uuid);
select public.export_my_data() as ana_export2 \gset

select is((select array_agg(m ->> 'body' order by m ->> 'created_at') from jsonb_array_elements((:'ana_export2'::jsonb) #> '{groups,0,messages}') m),
  array['Mein Wort', 'Zum zweiten Kapitel'], 'her chapter comment is among her words in the group, not Bea''s');
select is((:'ana_export2'::jsonb) #> '{groups,0,messages,1,chapter}',
  jsonb_build_object('buddy_read_id', :'br'::uuid, 'position', 2, 'kind', 'chapter', 'title', 'Kapitel 2', 'book_title', 'Middlemarch'),
  'with its chapter and the book');
select is((:'ana_export2'::jsonb) #> '{groups,0,messages,1,spoiler}', 'true'::jsonb, 'and the spoiler mark');
select is((:'ana_export2'::jsonb) #> '{groups,0,messages,0,chapter}', 'null'::jsonb, 'a message of the chat has no chapter');
select is((select (m ->> 'buddy_read_id') || ':' || (m ->> 'book_title') || ':' || (m ->> 'read_through')
             from jsonb_array_elements((:'ana_export2'::jsonb) #> '{groups,0,buddy_marks}') m),
  :'br' || ':Middlemarch:2', 'her marker in that read (one, hers)');
select is((:'ana_export2'::jsonb) #> '{groups,1,buddy_marks}', '[]'::jsonb, 'none in the other group');
select is((select (c ->> 'position') || ':' || (c ->> 'book_title') || ':' || ((c ->> 'last_read_at') is not null)::text
             from jsonb_array_elements((:'ana_export2'::jsonb) #> '{groups,0,buddy_cursors}') c),
  '2:Middlemarch:true', 'and where she read to in the thread (her cursor)');
select is((:'ana_export2'::jsonb) #> '{groups,1,buddy_cursors}', '[]'::jsonb, 'none in the other group');
select is((:'ana_export2'::jsonb) #>> '{notification_prefs,buddy_replies}', 'true', 'and the switch „Antworten in Buddy-Reads“');

reset role;
select set_config('request.jwt.claims', '', true);
select throws_ok($$ select public.export_my_data() $$, '42501', 'not_signed_in',
  'without a member there is nothing to export');

select * from finish();
rollback;
