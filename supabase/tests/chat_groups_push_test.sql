-- Push and mute for groups (docs/plans/groups.md, G5, D12, D24):
--   supabase test db
--
-- group_message: to every active member but the sender; not muted (8 hours, a week, always; a mute that has run out is none),
-- not across a block, not with the switch „Nachrichten in Gruppen“ off, not to a member who left or was removed; a system line
-- is none; a photo or a book card says what it was (media). group_added: to the member somebody put in (by hand, or back),
-- never to the creator and never to a call's joiner who came in herself; a mute does not silence it. group_invite (G6 calls
-- group_invite_enqueue): one per invited joiner, none for anybody not in the list (a later joiner), none for a block, the
-- switch, or a member who is in already. One insert is one call to the function: {event_ids: […]}. set_group_mute and the
-- switch in get_/set_notification_prefs. Counts are of named rows only.

begin;
select plan(78);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('GROUPPUSH', 'group push tests', 200);

create or replace function tests.member(p_name text)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          lower(p_name) || '-' || v_id || '@example.com',
          jsonb_build_object('terms_accepted', true, 'invite_code', 'GROUPPUSH', 'name', p_name),
          now(), now(), now());
  update public.profiles
     set birth_date = '1985-06-15', city = 'Leipzig', lat = 51.3397, lng = 12.3731, genres = array['lyrik']
   where id = v_id;
  insert into public.books (profile_id, kind, position, title) values (v_id, 'top', 1, 'Emma');
  update public.profiles set completed_at = now() where id = v_id;
  -- A device each, so the rules have somebody to push to.
  insert into public.push_subscriptions (profile_id, endpoint, p256dh, auth)
  values (v_id, 'https://push.example.test/' || v_id, repeat('B', 87), repeat('a', 22));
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

-- Her events of a kind, optionally for one conversation.
create or replace function tests.events(p_recipient uuid, p_kind text, p_conv uuid default null)
returns integer language sql security definer as $$
  select count(*)::int from public.push_events
   where recipient = p_recipient and kind = p_kind and (p_conv is null or conversation_id = p_conv);
$$;

grant usage on schema tests to authenticated;
grant execute on all functions in schema tests to authenticated;

select tests.member('Ida Test')   as ida \gset
select tests.member('Berit Test') as berit \gset
select tests.member('Clara Test') as clara \gset
select tests.member('Dora Test')  as dora \gset
select tests.member('Eva Test')   as eva \gset
select tests.member('Fay Test')   as fay \gset
select tests.connect(:'ida', :'berit');
select tests.connect(:'ida', :'clara');
select tests.connect(:'ida', :'dora');
select tests.connect(:'ida', :'eva');
select tests.connect(:'ida', :'fay');

-- ------------------------------------------------------------------ added by hand

select tests.act_as(:'ida');
select public.create_group('Krimi-Runde', array[:'berit', :'clara', :'dora']::uuid[], gen_random_uuid()) as g \gset
reset role;

select is(tests.events(:'berit', 'group_added', :'g') + tests.events(:'clara', 'group_added', :'g') + tests.events(:'dora', 'group_added', :'g'),
  3, 'each member the creator put in hears of it (group_added)');
select is(tests.events(:'ida', 'group_added'), 0, 'the creator does not');
select is((select count(*)::int from public.push_events where kind = 'group_added' and actor = :'ida' and conversation_id = :'g' and media is null and post_id is null),
  3, 'the actor is who added them, no media, no post');
select is(tests.events(:'ida', 'group_message'), 0, 'the system line „Gruppe erstellt“ is no push');

-- ------------------------------------------------------------------ a message

select tests.act_as(:'berit');
select public.send_message(:'g', 'Hallo zusammen', gen_random_uuid());
reset role;

select is(tests.events(:'ida', 'group_message', :'g') + tests.events(:'clara', 'group_message', :'g') + tests.events(:'dora', 'group_message', :'g'),
  3, 'a message goes to every active member');
select is(tests.events(:'berit', 'group_message'), 0, 'but not the sender');
select is((select count(*)::int from public.push_events where kind = 'group_message' and actor = :'berit' and media is null),
  3, 'each from the sender, without media');

set local role service_role;
select is(
  (select row(d ->> 'kind', d ->> 'conversation_id', d ->> 'group_title', (d ->> 'wanted')::boolean, d ->> 'actor_first_name',
              jsonb_array_length(d -> 'subscriptions'))::text
     from public.push_delivery((select id from public.push_events where recipient = :'ida' and kind = 'group_message')) d),
  row('group_message', :'g'::text, 'Krimi-Runde', true, 'Berit', 1)::text,
  'the function reads the group''s name as the title, the sender''s first name, the device');
reset role;

select tests.act_as(:'berit');
select public.send_book(:'g', '{"status":"reading","title":"Emma"}'::jsonb, null, gen_random_uuid(), null);
reset role;
select is((select count(*)::int from public.push_events where recipient = :'ida' and kind = 'group_message' and media = 'book_reading'),
  1, 'a book card says what it was');

-- ------------------------------------------------------------------ mute

select tests.act_as(:'clara');
select throws_ok(format($$ select public.set_group_mute(%L, now() - interval '1 minute') $$, :'g'),
  '23514', 'group_mute_invalid', 'a mute in the past is refused');
select throws_ok(format($$ select public.set_group_mute(%L, 'infinity') $$, gen_random_uuid()),
  '23514', 'group_unavailable', 'a group she is not in is refused');
select is(public.set_group_mute(:'g', now() + interval '8 hours') > now(), true, '8 hours');
reset role;
select tests.act_as(:'eva');
select throws_ok(format($$ select public.set_group_mute(%L, 'infinity') $$, :'g'),
  '23514', 'group_unavailable', 'a member who is not in the group cannot mute it');
reset role;

select tests.events(:'clara', 'group_message') as c0, tests.events(:'dora', 'group_message') as d0 \gset
select tests.act_as(:'berit');
select public.send_message(:'g', 'Stumm für Clara', gen_random_uuid());
reset role;
select is(tests.events(:'clara', 'group_message') - :c0, 0, 'a muted group sends Clara nothing');
select is(tests.events(:'dora', 'group_message') - :d0, 1, 'the others still hear it');

-- At send time the rules are asked again.
select id as muted_event from public.push_events where recipient = :'dora' and kind = 'group_message' order by created_at desc, id limit 1 \gset
select tests.act_as(:'dora');
select public.set_group_mute(:'g', now() + interval '1 week');
reset role;
set local role service_role;
select is((public.push_delivery(:'muted_event') ->> 'wanted')::boolean, false, 'a mute set after the event was written stops it at send time');
reset role;
select tests.act_as(:'dora');
select public.set_group_mute(:'g', null);
reset role;

select tests.act_as(:'clara');
select is(public.set_group_mute(:'g', 'infinity'), 'infinity'::timestamptz, 'always');
reset role;
select tests.act_as(:'berit');
select public.send_message(:'g', 'Immer stumm', gen_random_uuid());
reset role;
select is(tests.events(:'clara', 'group_message') - :c0, 0, 'always means always');
select is((select muted_until from public.chat_group_members where conversation_id = :'g' and member_id = :'clara'),
  'infinity'::timestamptz, 'the mute is on her membership row');

-- A mute that has run out is none.
update public.chat_group_members set muted_until = now() - interval '1 second' where conversation_id = :'g' and member_id = :'clara';
select tests.act_as(:'berit');
select public.send_message(:'g', 'Wieder laut', gen_random_uuid());
reset role;
select is(tests.events(:'clara', 'group_message') - :c0, 1, 'a mute that has run out sends again');

select tests.act_as(:'clara');
select public.set_group_mute(:'g', now() + interval '1 week');
select is(public.set_group_mute(:'g', null), null, 'sound on: null');
reset role;
select is((select muted_until from public.chat_group_members where conversation_id = :'g' and member_id = :'clara'),
  null, 'clears the row');

-- ------------------------------------------------------------------ the switch

select tests.act_as(:'dora');
select is((select groups from public.get_notification_prefs()), true, '„Nachrichten in Gruppen“ is on by default');
select is((select groups from public.set_notification_prefs(p_groups := false)), false, 'and turns off');
select is((select (requests and messages and accepts and feed_comments) from public.get_notification_prefs()), true,
  'without touching the others');
select is((select groups from public.set_notification_prefs(p_messages := false)), false, 'a null leaves the switch as it is');
select is((public.export_my_data() -> 'notification_prefs' ->> 'groups'), 'false', 'the export lists the switch');
reset role;
select tests.events(:'dora', 'group_message') as d1 \gset
select tests.act_as(:'berit');
select public.send_message(:'g', 'Dora hat den Schalter aus', gen_random_uuid());
reset role;
select is(tests.events(:'dora', 'group_message') - :d1, 0, 'with the switch off nothing comes');
select tests.act_as(:'dora');
select public.set_notification_prefs(p_groups := true, p_messages := true);
reset role;

-- ------------------------------------------------------------------ a block

select tests.act_as(:'clara');
select public.block_member(:'berit');
reset role;
select tests.events(:'clara', 'group_message') as c1, tests.events(:'ida', 'group_message') as i1 \gset
select tests.act_as(:'berit');
select public.send_message(:'g', 'Clara hat mich blockiert', gen_random_uuid());
reset role;
select is(tests.events(:'clara', 'group_message') - :c1, 0, 'a member who blocked the sender hears nothing');
select is(tests.events(:'ida', 'group_message') - :i1, 1, 'everybody else does');
select tests.events(:'berit', 'group_message') as b1 \gset
select tests.act_as(:'clara');
select public.send_message(:'g', 'Ich habe Berit blockiert', gen_random_uuid());
reset role;
select is(tests.events(:'berit', 'group_message') - :b1, 0, 'nor does the one who was blocked');
select tests.act_as(:'clara');
select public.unblock_member(:'berit');
reset role;

-- ------------------------------------------------------------------ left members

select tests.act_as(:'dora');
select public.leave_group(:'g');
reset role;
select tests.events(:'dora', 'group_message') as d2 \gset
select tests.act_as(:'berit');
select public.send_message(:'g', 'Dora ist weg', gen_random_uuid());
reset role;
select is(tests.events(:'dora', 'group_message') - :d2, 0, 'a member who left hears nothing');

-- Removed, and added back: the one who is put in again hears of it.
select tests.act_as(:'ida');
select public.add_group_members(:'g', array[:'dora', :'eva']::uuid[]);
reset role;
select is(tests.events(:'eva', 'group_added', :'g'), 1, 'a member added later hears of it');
select is(tests.events(:'dora', 'group_added', :'g'), 2, 'so does one who is added back (a second time)');
select is(tests.events(:'berit', 'group_added', :'g'), 1, 'nobody else does');

-- A mute does not silence „you were added“.
select tests.act_as(:'ida');
select public.remove_group_member(:'g', :'eva');
reset role;
select tests.act_as(:'eva');
reset role;
update public.chat_group_members set muted_until = 'infinity' where conversation_id = :'g' and member_id = :'eva';
select tests.act_as(:'ida');
select public.add_group_members(:'g', array[:'eva']::uuid[]);
reset role;
select is(tests.events(:'eva', 'group_added', :'g'), 2, 'a stale mute does not keep back „hinzugefügt“');
update public.chat_group_members set muted_until = null where conversation_id = :'g' and member_id = :'eva';

-- ------------------------------------------------------------------ a call's group: the invitation

-- G6 creates the call's group and calls group_invite_enqueue for the joiners it invites. A group made by hand is the stand-in.
select tests.act_as(:'ida');
select public.create_group('Effi Briest', array[:'berit', :'clara', :'dora']::uuid[], gen_random_uuid()) as g2 \gset
reset role;
delete from public.push_events;

select is(public.group_invite_enqueue(:'g2', :'ida', array[:'eva', :'fay']::uuid[]), 2, 'one invitation per invited joiner');
select is(tests.events(:'eva', 'group_invite', :'g2') + tests.events(:'fay', 'group_invite', :'g2'), 2, 'each is an event of her own');
select is((select count(*)::int from public.push_events where kind = 'group_invite' and actor = :'ida'), 2, 'from the author');
select is(tests.events(:'berit', 'group_invite') + tests.events(:'clara', 'group_invite') + tests.events(:'ida', 'group_invite'), 0,
  'none for a member who is in already, or for the author');

-- A later joiner is not in the author's list: she gets none.
select tests.member('Gina Test') as gina \gset
select tests.connect(:'ida', :'gina');
select is(tests.events(:'gina', 'group_invite'), 0, 'a later joiner is not invited by the push');

-- A block, the switch.
select tests.act_as(:'fay');
select public.block_member(:'ida');
reset role;
select tests.act_as(:'eva');
select public.set_notification_prefs(p_groups := false);
reset role;
delete from public.push_events;
select is(public.group_invite_enqueue(:'g2', :'ida', array[:'eva', :'fay']::uuid[]), 0, 'a block or the switch off: no invitation');

-- ------------------------------------------------------------------ one call per statement

delete from vault.secrets where name in ('push_function_url', 'push_webhook_secret');
select vault.create_secret('http://function.example.test/functions/v1/push', 'push_function_url');
select vault.create_secret('test-webhook-secret', 'push_webhook_secret');
select tests.act_as(:'eva');
select public.set_notification_prefs(p_groups := true);
reset role;
delete from public.push_events;
delete from net.http_request_queue;

select tests.act_as(:'berit');
select public.send_message(:'g2', 'Für alle drei', gen_random_uuid());
reset role;
select is((select count(*)::int from public.push_events where kind = 'group_message' and conversation_id = :'g2'), 3, 'a message to three members is three events');
select is((select count(*)::int from net.http_request_queue q where q.url = 'http://function.example.test/functions/v1/push'), 1,
  'but one call to the function');
select is((select jsonb_array_length(convert_from(q.body, 'utf8')::jsonb -> 'event_ids') from net.http_request_queue q),
  3, 'carrying all three ids');
select is((select (convert_from(q.body, 'utf8')::jsonb -> 'event_ids') ?& (select array_agg(id::text) from public.push_events)
             from net.http_request_queue q), true, 'the ones just written');
select is((select not (convert_from(q.body, 'utf8')::jsonb ? 'event_id') from net.http_request_queue q), true, 'and no single id');

delete from net.http_request_queue;
select tests.act_as(:'ida');
select public.create_group('Noch eine', array[:'berit', :'clara', :'dora', :'eva']::uuid[], gen_random_uuid()) as g3 \gset
reset role;
select is((select count(*)::int from net.http_request_queue q where q.url = 'http://function.example.test/functions/v1/push'), 1,
  'creating a group for four members is four group_added events and one call');

delete from net.http_request_queue;
select is(public.group_invite_enqueue(:'g3', :'ida', array[:'gina']::uuid[]), 1, 'one invitation');
select is((select count(*)::int from net.http_request_queue q where q.url = 'http://function.example.test/functions/v1/push'), 1,
  'is one call; a set of joiners would be one too');

-- ------------------------------------------------------------------ the release window

-- The old function answers {event_ids} with 400 and marks nothing: the sweep hands unsent events over again.
delete from public.push_events;
delete from net.http_request_queue;
select tests.act_as(:'berit');
select public.send_message(:'g2', 'Im Release-Fenster', gen_random_uuid());
reset role;
delete from net.http_request_queue;
select public.push_events_resend();
select is((select count(*)::int from net.http_request_queue), 0, 'a fresh event is not sent again (a call may be in flight)');

update public.push_events set created_at = now() - interval '5 minutes';
select public.push_events_resend();
select is((select jsonb_array_length(convert_from(q.body, 'utf8')::jsonb -> 'event_ids') from net.http_request_queue q), 3,
  'unsent events older than 90 seconds go again, in one call');

delete from net.http_request_queue;
update public.push_events set sent_at = now() where recipient = :'ida';
update public.push_events set error = 'not_wanted' where recipient = :'clara';
select public.push_events_resend();
select is((select jsonb_array_length(convert_from(q.body, 'utf8')::jsonb -> 'event_ids') from net.http_request_queue q), 1,
  'a sent one and a failed one are left alone');

delete from net.http_request_queue;
update public.push_events set created_at = now() - interval '2 hours';
select public.push_events_resend();
select is((select count(*)::int from net.http_request_queue), 0, 'and nothing older than an hour');
select ok(exists (select 1 from cron.job where jobname = 'resend-push-events' and schedule = '* * * * *'), 'every minute');

-- ------------------------------------------------------------------ chapter_reply (G11, D22)

-- A fresh group with a buddy read: a comment is no push, an answer to a comment is one, for the answered writer only.
select tests.act_as(:'ida');
select public.create_group('Neue Runde', array[:'berit', :'clara', :'dora']::uuid[], gen_random_uuid()) as g9 \gset
select public.create_buddy_read(:'g9', '{"title":"Effi Briest"}', gen_random_uuid()) as r9 \gset
select public.set_buddy_chapters(:'r9', 'count', 3);
reset role;
select id as ch1 from public.buddy_read_chapters where buddy_read_id = :'r9' and position = 2 \gset

select tests.act_as(:'berit');
select (public.send_message(:'g9', 'Kapitel 2 gefällt mir', gen_random_uuid(), p_chapter => :'ch1')).id as k1 \gset
reset role;
select is((select count(*)::int from public.push_events where message_id = :'k1'), 0, 'a comment in a chapter is no push for anybody');
select tests.act_as(:'clara');
select (public.send_message(:'g9', 'Mir auch', gen_random_uuid(), p_chapter => :'ch1', p_reply_to => :'k1')).id as k2 \gset
reset role;
select is((select string_agg(recipient::text, ',') from public.push_events where message_id = :'k2'), :'berit',
  'an answer is one, to the writer of the comment that was answered and nobody else');
select is((select kind || ':' || actor::text || ':' || conversation_id::text from public.push_events where message_id = :'k2'),
  'chapter_reply:' || :'clara' || ':' || :'g9', 'from the answerer, about the group');

set local role service_role;
select is(
  (select row(d ->> 'kind', d #>> '{chapter,position}', d #>> '{chapter,kind}', d #>> '{chapter,book_title}', d ->> 'actor_first_name',
              (d ->> 'wanted')::boolean)::text
     from public.push_delivery((select id from public.push_events where message_id = :'k2')) d),
  row('chapter_reply', '2', 'chapter', 'Effi Briest', 'Clara', true)::text,
  'the function reads the book and the chapter for the title, the answerer''s first name; never the words');
reset role;

select tests.act_as(:'berit');
select is((select buddy_replies from public.get_notification_prefs()), true, '„Antworten in Buddy-Reads“ is on by default');
select is((select buddy_replies from public.set_notification_prefs(p_buddy_replies := false)), false, 'and turns off');
select is(public.export_my_data() #>> '{notification_prefs,buddy_replies}', 'false', 'the export lists the switch');
reset role;
set local role service_role;
select is((select (d ->> 'wanted')::boolean from public.push_delivery((select id from public.push_events where message_id = :'k2')) d), false,
  'a switch turned off since is seen by the function before it sends');
reset role;

-- ------------------------------------------------------------------ communities: notify gate (D5)

select tests.member('Hela Test') as hela \gset
select tests.member('Ines Test') as ines \gset
select tests.member('Jona Test') as jona \gset

delete from public.push_events;
select tests.act_as(:'hela');
select public.create_community('Push Community', 'Text', array[:'ines']::uuid[], gen_random_uuid()) as gc \gset
reset role;
select is(tests.events(:'ines', 'group_added', :'gc'), 1,
  'an initial community member with notify off still gets group_added');

delete from public.push_events;
select tests.act_as(:'hela');
select public.send_message(:'gc', 'Ohne Opt-in', gen_random_uuid());
reset role;
select is(tests.events(:'ines', 'group_message', :'gc'), 0,
  'a community member with notify off gets no group_message push');

select tests.act_as(:'ines');
select lives_ok(format($$ select public.set_group_notify(%L, true) $$, :'gc'), 'she turns notifications on');
reset role;
delete from public.push_events;
select tests.act_as(:'hela');
select public.send_message(:'gc', 'Mit Opt-in', gen_random_uuid());
reset role;
select is(tests.events(:'ines', 'group_message', :'gc'), 1, 'with notify on she gets the group_message push');
set local role service_role;
select is((public.push_delivery((select id from public.push_events where recipient = :'ines' and kind = 'group_message' and conversation_id = :'gc')) ->> 'wanted')::boolean,
  true, 'the delivery recheck wants it while notify is on');
reset role;
select tests.act_as(:'ines');
select lives_ok(format($$ select public.set_group_notify(%L, false) $$, :'gc'), 'she turns notifications off again');
reset role;
set local role service_role;
select is((public.push_delivery((select id from public.push_events where recipient = :'ines' and kind = 'group_message' and conversation_id = :'gc')) ->> 'wanted')::boolean,
  false, 'a switch turned off since stops the event at delivery time');
reset role;
delete from public.push_events;
select tests.act_as(:'hela');
select public.send_message(:'gc', 'Wieder aus', gen_random_uuid());
reset role;
select is(tests.events(:'ines', 'group_message', :'gc'), 0, 'notify off again: no group_message push again');

-- group_invite keeps pushing into a community (an invitee has no membership row).
select is(public.group_invite_enqueue(:'gc', :'hela', array[:'jona']::uuid[], null), 1,
  'an invitation into a community is still pushed');
select is(tests.events(:'jona', 'group_invite', :'gc'), 1, 'the invitee has her group_invite event');

-- chapter_reply is unchanged: buddy_replies and mute govern it, never notify.
delete from public.push_events;
select tests.act_as(:'hela');
select public.create_group('Push Privat', array[:'ines', :'jona']::uuid[], gen_random_uuid()) as gp \gset
select public.create_buddy_read(:'gp', '{"title":"Emma"}', gen_random_uuid()) as rp \gset
select public.set_buddy_chapters(:'rp', 'count', 2);
reset role;
select id as pch from public.buddy_read_chapters where buddy_read_id = :'rp' and position = 2 \gset
select tests.act_as(:'ines');
select lives_ok(format($$ select public.set_group_notify(%L, false) $$, :'gp'), 'a private group member turns notifications off');
select (public.send_message(:'gp', 'Kapitelkommentar', gen_random_uuid(), p_chapter => :'pch')).id as pcomment \gset
reset role;
delete from public.push_events;
select tests.act_as(:'hela');
select public.send_message(:'gp', 'Antwort', gen_random_uuid(), p_chapter => :'pch', p_reply_to => :'pcomment');
reset role;
select is(tests.events(:'ines', 'chapter_reply', :'gp'), 1,
  'chapter_reply still reaches the answered writer with notify off');

-- ------------------------------------------------------------------ who may call what

select ok(has_function_privilege('authenticated', 'public.set_group_mute(uuid, timestamptz)', 'execute'), 'a member mutes her own groups');
select ok(not has_function_privilege('anon', 'public.set_group_mute(uuid, timestamptz)', 'execute'), 'a visitor does not');
select ok(not has_function_privilege('authenticated', 'public.group_invite_enqueue(uuid, uuid, uuid[], uuid)', 'execute')
      and not has_function_privilege('authenticated', 'public.push_enqueue_many(uuid[], text, uuid, uuid, text, uuid, uuid)', 'execute'),
  'the enqueues are the database''s own');

select * from finish();
rollback;
