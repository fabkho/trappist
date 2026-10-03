-- Realtime: one private channel per member, fed by the database (#15, #16):
--   supabase test db
--
-- Joining a private channel is a select on realtime.messages with
-- realtime.topic() set to the channel's topic, as the member: the policy lets
-- her join member:<her id> and nothing else, and nobody may send on a member
-- topic but the database. The triggers send message.new and message.read to
-- the two members of a conversation and inbox.changed to whoever's view of a
-- connection changed — never to the member whose request was declined.
-- (web/tests/realtime.test.ts does the round trip through the Realtime server.)

begin;
select plan(19);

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

select * from finish();
rollback;
