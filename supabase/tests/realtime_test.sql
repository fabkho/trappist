-- Realtime: one private channel per member, fed by the database (#15, #16):
--   supabase test db
--
-- Joining a private channel is a select on realtime.messages with
-- realtime.topic() set to the channel's topic, as the member: the policy lets
-- her join member:<her id> and nothing else, and nobody may send on a member
-- topic but the database. The triggers send message.new and message.read to
-- the two members of a conversation and inbox.changed to whoever's view of a
-- connection changed — never to the member whose request was declined. A group (G2)
-- is sent to its active members' topics only: message.new and message.reaction not
-- to one who left or was removed, not across a block, not before a later joiner's
-- joining (a reaction on an older message), message.read to the reader's own
-- topic, group.changed to every active member and to the one just removed.
-- (web/tests/realtime.test.ts does the round trip through the Realtime server.)

begin;
select plan(61);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('REALTIME', 'realtime tests', 50);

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

-- What Realtime does when a member joins `p_topic`: the topic as a setting,
-- then a select on realtime.messages as her.
create or replace function tests.may_join(p_topic text)
returns boolean language plpgsql as $$
begin
  perform set_config('realtime.topic', p_topic, true);
  return exists (select 1 from realtime.messages where topic = p_topic and extension = 'broadcast');
end;
$$;

insert into public.weekends (id, title, starts_on, ends_on, location)
  values ('abababab-0000-4000-8000-000000000001', 'Echtzeitwochenende', '2026-05-01', '2026-05-03', 'Eifel');

create or replace function tests.member(p_name text)
returns uuid language plpgsql as $$
declare v_id uuid;
begin
  v_id := tests.signup(lower(p_name) || '-' || gen_random_uuid() || '@example.com',
                       jsonb_build_object('name', p_name, 'invite_code', 'REALTIME'));
  update public.profiles
     set birth_date = '1985-06-15', city = 'Leipzig', lat = 51.3397, lng = 12.3731, genres = array['lyrik']
   where id = v_id;
  insert into public.profile_weekends (profile_id, weekend_id)
    values (v_id, 'abababab-0000-4000-8000-000000000001');
  insert into public.books (profile_id, kind, position, title) values (v_id, 'top', 1, 'Emma');
  update public.profiles set completed_at = now() where id = v_id;
  return v_id;
end;
$$;

-- Events on a member's topic, by kind and about whom, sent in this test.
create or replace function tests.events(p_member uuid, p_event text, p_about text, p_key text default 'member_id')
returns integer language sql as $$
  select count(*)::int from realtime.messages
   where topic = public.member_topic(p_member) and event = p_event and payload ->> p_key = p_about;
$$;

select tests.member('Ana')  as ana_id \gset
select tests.member('Bea')  as bea_id \gset
select tests.member('Cleo') as cleo_id \gset
select tests.member('Dora') as dora_id \gset
grant usage on schema tests to authenticated;
grant execute on all functions in schema tests to authenticated;

-- A message on each of their topics, so joining has something to see.
insert into realtime.messages (topic, extension, event, payload, private) values
  (public.member_topic(:'ana_id'), 'broadcast', 'probe', '{}', true),
  (public.member_topic(:'bea_id'), 'broadcast', 'probe', '{}', true);

-- ------------------------------------------------------------ authorization

select tests.act_as(:'ana_id');
select ok(tests.may_join(public.member_topic(:'ana_id')), 'Ana may join her own topic');
select ok(not tests.may_join(public.member_topic(:'bea_id')), 'not Bea''s');
select ok(not tests.may_join('member:*'), 'nor anything made up');
select throws_ok(
  format($$ insert into realtime.messages (topic, extension, event, payload, private)
            values (%L, 'broadcast', 'message.new', '{}', true) $$, public.member_topic(:'bea_id')),
  '42501', null, 'she cannot send on Bea''s topic');
select throws_ok(
  format($$ insert into realtime.messages (topic, extension, event, payload, private)
            values (%L, 'broadcast', 'message.new', '{}', true) $$, public.member_topic(:'ana_id')),
  '42501', null, 'nor on her own: only the database sends');
reset role;
select ok(not has_function_privilege('authenticated', 'public.messages_broadcast_new()', 'execute'),
  'and the broadcasting triggers are the database''s alone');

-- --------------------------------------------------------- inbox.changed

select tests.act_as(:'ana_id');
select public.request_connection(:'bea_id') as ab_conn \gset
reset role;
select is(tests.events(:'bea_id', 'inbox.changed', :'ana_id'), 1, 'Ana asks Bea: Bea hears of it');
select is((select payload ->> 'state' from realtime.messages
            where topic = public.member_topic(:'bea_id') and event = 'inbox.changed' and payload ->> 'member_id' = :'ana_id'),
  'incoming', 'as incoming');
select is(tests.events(:'ana_id', 'inbox.changed', :'bea_id'), 1, 'and Ana''s other devices, as requested');

select tests.act_as(:'cleo_id');
select public.request_connection(:'dora_id') as cd_conn \gset
select tests.act_as(:'dora_id');
select public.respond_connection(:'cd_conn', false);
reset role;
select is(tests.events(:'cleo_id', 'inbox.changed', :'dora_id'), 1,
  'Dora declines Cleo: Cleo hears nothing beyond her own request (a decline is never revealed)');
select is(tests.events(:'dora_id', 'inbox.changed', :'cleo_id'), 2, 'Dora''s own devices hear it gone');

select tests.act_as(:'bea_id');
select public.respond_connection(:'ab_conn', true);
select public.conversation_with(:'ana_id') as ab_conv \gset
reset role;
select is((select array_agg(payload ->> 'state' order by payload ->> 'state') from realtime.messages
            where event = 'inbox.changed'
              and ((topic = public.member_topic(:'ana_id') and payload ->> 'member_id' = :'bea_id')
                or (topic = public.member_topic(:'bea_id') and payload ->> 'member_id' = :'ana_id'))
              and payload ->> 'state' = 'connected'),
  array['connected', 'connected'], 'Bea accepts: both hear connected');
select is(tests.events(:'ana_id', 'message.new', :'ab_conv', 'conversation_id'), 1,
  'and both get the system line that opens their conversation');

-- ------------------------------------------------------------ message.new

select tests.act_as(:'ana_id');
select (public.send_message(:'ab_conv', 'Hallo Bea', gen_random_uuid())).id as m1 \gset
reset role;
select is(
  (select payload - 'created_at' from realtime.messages
    where topic = public.member_topic(:'bea_id') and event = 'message.new' and payload ->> 'id' = :'m1'),
  (select to_jsonb(m) - 'created_at' from public.messages m where id = :'m1'),
  'Ana writes: Bea gets the whole row');
select is(tests.events(:'ana_id', 'message.new', :'m1', 'id'), 1, 'Ana''s other devices too');
select is(
  (select count(*)::int from realtime.messages
    where event = 'message.new' and payload ->> 'id' = :'m1'
      and topic not in (public.member_topic(:'ana_id'), public.member_topic(:'bea_id'))),
  0, 'nobody else');

-- ----------------------------------------------------------- message.read

select tests.act_as(:'bea_id');
select public.mark_read(:'ab_conv');
reset role;
select is(
  (select payload - 'read_at' from realtime.messages
    where topic = public.member_topic(:'ana_id') and event = 'message.read' and payload ->> 'conversation_id' = :'ab_conv'),
  jsonb_build_object('conversation_id', :'ab_conv', 'reader_id', :'bea_id',
    'up_to', (select to_jsonb(created_at) from public.messages where id = :'m1'))
    || jsonb_build_object('id', (select payload ->> 'id' from realtime.messages
                                  where topic = public.member_topic(:'ana_id') and event = 'message.read'
                                    and payload ->> 'conversation_id' = :'ab_conv')),
  'Bea reads: Ana hears who read up to which message');
select is(tests.events(:'bea_id', 'message.read', :'ab_conv', 'conversation_id'), 1, 'and so do Bea''s devices');
select is(
  (select count(*)::int from realtime.messages
    where event = 'message.read' and payload ->> 'conversation_id' = :'ab_conv'
      and topic not in (public.member_topic(:'ana_id'), public.member_topic(:'bea_id'))),
  0, 'nobody else');

-- ------------------------------------------------------------------- groups

select tests.member('Eva') as eva_id \gset
insert into public.connections (requester_id, addressee_id, status, responded_at) values
  (:'ana_id', :'cleo_id', 'accepted', now()),
  (:'ana_id', :'dora_id', 'accepted', now()),
  (:'ana_id', :'eva_id', 'accepted', now());

select tests.act_as(:'ana_id');
select public.create_group('Echtzeit', array[:'bea_id', :'cleo_id', :'dora_id']::uuid[], gen_random_uuid()) as g \gset
reset role;
select id as g_line from public.messages where conversation_id = :'g' \gset

select is((select count(*)::int from realtime.messages where event = 'message.new' and payload ->> 'id' = :'g_line'
            and topic in (select public.member_topic(m) from unnest(array[:'ana_id', :'bea_id', :'cleo_id', :'dora_id']::uuid[]) m)), 4,
  'a new group: its first line reaches the four members');
select is((select count(*)::int from realtime.messages where event = 'message.new' and payload ->> 'id' = :'g_line'), 4, 'and nobody else');
select is((select count(*)::int from realtime.messages where event = 'group.changed' and payload ->> 'conversation_id' = :'g'
            and topic in (select public.member_topic(m) from unnest(array[:'ana_id', :'bea_id', :'cleo_id', :'dora_id']::uuid[]) m)), 4,
  'group.changed tells each of the four that the group is there');

select tests.act_as(:'bea_id');
select (public.send_message(:'g', 'Hallo Runde', gen_random_uuid())).id as gm1 \gset
reset role;
select is((select count(*)::int from realtime.messages where event = 'message.new' and payload ->> 'id' = :'gm1'), 4,
  'a group message reaches every active member, its sender''s other devices included');
select is(tests.events(:'eva_id', 'message.new', :'g', 'conversation_id'), 0, 'and a stranger''s topic nothing');
select is((select payload - 'created_at' from realtime.messages where topic = public.member_topic(:'dora_id') and event = 'message.new' and payload ->> 'id' = :'gm1'),
  (select to_jsonb(m) - 'created_at' from public.messages m where id = :'gm1'), 'with the whole row, as in 1:1');

-- A block inside the group: the pair do not hear of each other, everybody else hears of both.
select tests.act_as(:'bea_id');
select public.block_member(:'cleo_id');
reset role;
select tests.act_as(:'cleo_id');
select (public.send_message(:'g', 'Cleo schreibt', gen_random_uuid())).id as gm2 \gset
reset role;
select is((select string_agg(distinct t.n, ',' order by t.n) from (select case topic when public.member_topic(:'ana_id') then 'ana'
                                                                                     when public.member_topic(:'bea_id') then 'bea'
                                                                                     when public.member_topic(:'cleo_id') then 'cleo'
                                                                                     when public.member_topic(:'dora_id') then 'dora' end n
             from realtime.messages where event = 'message.new' and payload ->> 'id' = :'gm2') t), 'ana,cleo,dora',
  'Cleo writes: not to Bea, who blocked her');
select tests.act_as(:'bea_id');
select (public.send_message(:'g', 'Bea schreibt', gen_random_uuid())).id as gm3 \gset
reset role;
select is(tests.events(:'cleo_id', 'message.new', :'gm3', 'id'), 0, 'Bea writes: not to Cleo');
select is(tests.events(:'dora_id', 'message.new', :'gm3', 'id'), 1, 'but to the others');

-- A system line about the blocked: the member who blocked her is not told of it.
select tests.act_as(:'ana_id');
select public.set_group_admin(:'g', :'cleo_id', true);
reset role;
select id as g_admin_line from public.messages where conversation_id = :'g' and body = 'group_admin' \gset
select is(tests.events(:'bea_id', 'message.new', :'g_admin_line', 'id'), 0, 'a line that names Cleo does not go to Bea');
select is(tests.events(:'dora_id', 'message.new', :'g_admin_line', 'id'), 1, 'but to Dora');
select is(tests.events(:'bea_id', 'group.changed', :'g', 'conversation_id'), 2, 'group.changed is for the group, not the pair: Bea has the creation''s and the roles''');

-- Reactions follow the same fan-out (on Ana's message: Cleo cannot read Bea's).
select tests.act_as(:'ana_id');
select (public.send_message(:'g', 'Ana schreibt', gen_random_uuid())).id as am1 \gset
reset role;
select tests.act_as(:'cleo_id');
insert into public.message_reactions (message_id, account_id, emoji) values (:'am1', :'cleo_id', '📚');
reset role;
select is((select count(*)::int from realtime.messages where event = 'message.reaction' and payload ->> 'message_id' = :'am1'
            and topic in (select public.member_topic(m) from unnest(array[:'ana_id', :'cleo_id', :'dora_id']::uuid[]) m)), 3,
  'Cleo reacts: Ana, Cleo and Dora hear of it');
select is(tests.events(:'bea_id', 'message.reaction', :'am1', 'message_id'), 0, 'not Bea, who blocked her');
select tests.act_as(:'dora_id');
insert into public.message_reactions (message_id, account_id, emoji) values (:'am1', :'dora_id', '🔥');
reset role;
select is(tests.events(:'bea_id', 'message.reaction', :'am1', 'message_id'), 1, 'Dora reacts: Bea hears of it');
select tests.act_as(:'bea_id');
select public.unblock_member(:'cleo_id');
reset role;

-- message.read to herself only.
select tests.act_as(:'bea_id');
select public.mark_read(:'g');
reset role;
select is((select count(*)::int from realtime.messages where event = 'message.read' and payload ->> 'conversation_id' = :'g'), 1,
  'a group has no receipts: one message.read for the one who read');
select is(tests.events(:'bea_id', 'message.read', :'g', 'conversation_id'), 1, 'to her own topic');
select is((select payload ->> 'reader_id' from realtime.messages where event = 'message.read' and payload ->> 'conversation_id' = :'g'),
  :'bea_id', 'naming her');
select tests.act_as(:'bea_id');
select public.mark_read(:'g');
reset role;
select is((select count(*)::int from realtime.messages where event = 'message.read' and payload ->> 'conversation_id' = :'g'), 1,
  'and none when the cursor does not move');

-- A later joiner hears new messages, not reactions on the older ones.
select tests.act_as(:'ana_id');
select public.add_group_members(:'g', array[:'eva_id']::uuid[]);
reset role;
select tests.act_as(:'bea_id');
select (public.send_message(:'g', 'Willkommen', gen_random_uuid())).id as gm4 \gset
reset role;
select is(tests.events(:'eva_id', 'message.new', :'gm4', 'id'), 1, 'Eva, added later, hears the new message');
select tests.act_as(:'ana_id');
insert into public.message_reactions (message_id, account_id, emoji) values (:'am1', :'ana_id', '❤️');
reset role;
select is(tests.events(:'eva_id', 'message.reaction', :'am1', 'message_id'), 0, 'but not a reaction on one from before her joining');
select is(tests.events(:'dora_id', 'message.reaction', :'am1', 'message_id'), 3, 'while the others hear of all three');

-- Leaving and removal: told by group.changed, then nothing else.
select tests.act_as(:'dora_id');
select public.leave_group(:'g');
reset role;
select is((select count(*)::int from realtime.messages where event = 'group.changed' and payload ->> 'conversation_id' = :'g'
            and topic = public.member_topic(:'dora_id')), 4, 'Dora leaves: she is told (creation, the roles, Eva''s coming, her leaving) so her list drops the row');
select tests.act_as(:'ana_id');
select public.remove_group_member(:'g', :'cleo_id');
reset role;
select is((select count(*)::int from realtime.messages where event = 'group.changed' and payload ->> 'conversation_id' = :'g'
            and topic = public.member_topic(:'cleo_id')), 5, 'Ana removes Cleo: she is told too');
select tests.act_as(:'bea_id');
select (public.send_message(:'g', 'nur noch wir', gen_random_uuid())).id as gm5 \gset
insert into public.message_reactions (message_id, account_id, emoji) values (:'gm5', :'bea_id', '😂');
reset role;
select is((select count(*)::int from realtime.messages where event in ('message.new', 'message.reaction')
            and (payload ->> 'id' = :'gm5' or payload ->> 'message_id' = :'gm5')
            and topic in (select public.member_topic(m) from unnest(array[:'dora_id', :'cleo_id']::uuid[]) m)), 0,
  'the one who left and the one removed hear no message and no reaction any more');
select is((select count(*)::int from realtime.messages where event = 'message.new' and payload ->> 'id' = :'gm5'), 3,
  'it goes to the three who are in: Ana, Bea and Eva');
select tests.act_as(:'ana_id');
select public.rename_group(:'g', 'Neuer Name');
reset role;
select is((select count(*)::int from realtime.messages where event = 'group.changed' and payload ->> 'conversation_id' = :'g'
            and topic in (select public.member_topic(m) from unnest(array[:'dora_id', :'cleo_id']::uuid[]) m)), 9,
  'a rename is for the members: neither of the two is told again (their counts stay)');
select is(tests.events(:'eva_id', 'group.changed', :'g', 'conversation_id'), 4, 'Eva was told when she came in, of the leaving, of the removal and of the rename');

-- Buddy reads (G11): a chapter comment is the message row under its own event, chapter.message.new, carrying its chapter_id and spoiler (message.new stays the chat's); buddy_read.changed goes to
-- every active member (and nobody who is out); D23: a thread is read in full, so a later joiner hears what is said in it.
select tests.member('Fred') as fred_id \gset
insert into public.connections (requester_id, addressee_id, status, responded_at) values (:'ana_id', :'fred_id', 'accepted', now());
select tests.act_as(:'ana_id');
select public.create_buddy_read(:'g', '{"title":"Emma"}', gen_random_uuid()) as br \gset
select public.set_buddy_chapters(:'br', 'count', 2);
reset role;
select id as ch1 from public.buddy_read_chapters where buddy_read_id = :'br' and position = 1 \gset
select is(tests.events(:'ana_id', 'buddy_read.changed', :'br', 'buddy_read_id')
        + tests.events(:'bea_id', 'buddy_read.changed', :'br', 'buddy_read_id')
        + tests.events(:'eva_id', 'buddy_read.changed', :'br', 'buddy_read_id'), 6,
  'buddy_read.changed: creating and dividing reach each of the three members twice');
select is(tests.events(:'dora_id', 'buddy_read.changed', :'br', 'buddy_read_id')
        + tests.events(:'cleo_id', 'buddy_read.changed', :'br', 'buddy_read_id'), 0, 'and not the one who left or the one removed');
select is((select payload - 'id' from realtime.messages where event = 'buddy_read.changed' and topic = public.member_topic(:'bea_id') limit 1),
  jsonb_build_object('buddy_read_id', :'br'::uuid, 'conversation_id', :'g'::uuid), 'the payload names the read and the group, nobody');
select tests.act_as(:'bea_id');
select public.set_buddy_mark(:'br', 1);
reset role;
select is(tests.events(:'ana_id', 'buddy_read.changed', :'br', 'buddy_read_id'), 3, 'a marker that moved is news for the group');
select tests.act_as(:'bea_id');
select public.set_buddy_mark(:'br', 1);
reset role;
select is(tests.events(:'ana_id', 'buddy_read.changed', :'br', 'buddy_read_id'), 3, 'the same marker again is none');

select tests.act_as(:'bea_id');
select (public.send_message(:'g', 'Kapitel 1', gen_random_uuid(), p_chapter => :'ch1', p_spoiler => true)).id as k1 \gset
reset role;
select is((select count(*)::int from realtime.messages where event = 'chapter.message.new' and payload ->> 'id' = :'k1'
            and payload ->> 'chapter_id' = :'ch1' and (payload ->> 'spoiler')::boolean), 3,
  'a comment goes out as chapter.message.new, with chapter_id and spoiler, to the three members');
select is((select count(*)::int from realtime.messages where event = 'message.new' and payload ->> 'id' = :'k1'), 0,
  'and never as message.new: an app from before the buddy reads would draw it in the chat, unveiled');
select is((select count(*)::int from realtime.messages where event = 'chapter.message.new' and payload ->> 'id' = :'k1'
            and topic in (select public.member_topic(m) from unnest(array[:'dora_id', :'cleo_id']::uuid[]) m)), 0,
  'and not to the two who are out');

-- Fred comes in after the comment (a group by hand: the chat starts at her joining), and still hears of it
select tests.act_as(:'ana_id');
select public.add_group_members(:'g', array[:'fred_id']::uuid[]);
insert into public.message_reactions (message_id, account_id, emoji) values (:'k1', :'ana_id', '❤️');
reset role;
select is(tests.events(:'fred_id', 'chapter.message.reaction', :'k1', 'message_id'), 1,
  'a reaction on a comment from before his joining reaches him as chapter.message.reaction: every thread is read in full (D23)');
select is(tests.events(:'eva_id', 'chapter.message.reaction', :'k1', 'message_id'), 1, 'and the others');
select is((select payload ->> 'chapter_id' from realtime.messages where event = 'chapter.message.reaction' and payload ->> 'message_id' = :'k1' limit 1),
  :'ch1', 'it names the chapter');
select is((select count(*)::int from realtime.messages where event = 'message.reaction' and payload ->> 'message_id' = :'k1'), 0,
  'and is never a message.reaction');
select tests.act_as(:'ana_id');
select public.mark_read(:'g', null, :'ch1'::uuid);
reset role;
select is(tests.events(:'ana_id', 'chapter.message.read', :'g', 'conversation_id'), 1, 'reading a thread tells her own devices as chapter.message.read');
select is((select count(*)::int from realtime.messages where event = 'message.read' and payload ->> 'conversation_id' = :'g'
            and topic = public.member_topic(:'ana_id') and payload ? 'chapter_id'), 0, 'never as message.read');

select * from finish();
rollback;
