-- Conversations and messages (#15, #16):
--   supabase test db
--
-- As real members: a conversation exists only once a request is accepted;
-- nobody but the two members of a connected pair reads or writes it (not a
-- stranger, not a third member, not a pending, declined or withdrawn pair, not
-- an unfinished member); sending is idempotent on client_id and limited to 30
-- a minute; mark_read touches only the other member's messages; the inbox
-- shows conversations, unread counts and requests both ways without revealing
-- a decline; pages come newest first. Counts are of named rows only.

begin;
select plan(74);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('MESSAGES', 'message tests', 50);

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

insert into public.weekends (id, title, starts_on, ends_on, location)
  values ('eeeeeeee-0000-4000-8000-000000000001', 'Gesprächswochenende', '2026-05-01', '2026-05-03', 'Eifel');

create or replace function tests.member(p_name text, p_complete boolean default true)
returns uuid language plpgsql as $$
declare v_id uuid;
begin
  v_id := tests.signup(lower(p_name) || '-' || gen_random_uuid() || '@example.com',
                       jsonb_build_object('name', p_name, 'invite_code', 'MESSAGES'));
  update public.profiles
     set birth_date = '1985-06-15', city = 'Leipzig', lat = 51.3397, lng = 12.3731, genres = array['lyrik']
   where id = v_id;
  insert into public.profile_weekends (profile_id, weekend_id)
    values (v_id, 'eeeeeeee-0000-4000-8000-000000000001');
  insert into public.books (profile_id, kind, position, title) values (v_id, 'top', 1, 'Emma');
  if p_complete then
    update public.profiles set completed_at = now() where id = v_id;
  end if;
  return v_id;
end;
$$;

-- A pair connected without the request dance, as the database would hold it.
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

select tests.member('Ana')  as ana_id \gset
select tests.member('Bea')  as bea_id \gset
select tests.member('Cleo') as cleo_id \gset
select tests.member('Dora') as dora_id \gset
select tests.member('Eva')  as eva_id \gset
select tests.member('Fia')  as fia_id \gset
select tests.member('Gaby') as gaby_id \gset
select tests.member('Hana') as hana_id \gset
select tests.member('Inge', false) as inge_id \gset
select tests.member('Rita') as rita_id \gset
select tests.member('Sina') as sina_id \gset
select tests.member('Jana') as jana_id \gset
grant usage on schema tests to authenticated;

-- ----------------------------------------------- nothing is written directly

select tests.act_as(:'ana_id');

select throws_ok(
  format($$ insert into public.conversations (connection_id) values (%L) $$, gen_random_uuid()),
  '42501', null, 'a member cannot open a conversation herself');
select throws_ok(
  format($$ insert into public.messages (conversation_id, sender_id, body, client_id) values (%L, %L, 'x', %L) $$,
         gen_random_uuid(), :'ana_id', gen_random_uuid()),
  '42501', null, 'nor insert a message');
select throws_ok($$ update public.messages set read_at = now() $$, '42501', null, 'nor mark one read by updating it');
select throws_ok($$ delete from public.messages $$, '42501', null, 'nor delete one');
select ok(not has_function_privilege('anon', 'public.send_message(uuid, text, uuid, uuid, uuid, boolean)', 'execute'),
  'a visitor cannot send anything');
select ok(not has_function_privilege('authenticated', 'public.post_message(uuid, text, text, uuid, text, text, integer, integer, text, integer, smallint[], uuid, jsonb, uuid, boolean)', 'execute'),
  'and nobody reaches the shared insert around send_message');

-- ------------------------------------------- a conversation only on accept

select public.request_connection(:'bea_id') as ab_conn \gset
select is(public.conversation_with(:'bea_id'), null, 'asked, not answered: no conversation yet');
reset role;
select is((select count(*)::int from public.conversations where connection_id = :'ab_conn'), 0,
  'none in the table either');

select tests.act_as(:'bea_id');
select public.respond_connection(:'ab_conn', true);
select public.conversation_with(:'ana_id') as ab_conv \gset
select isnt(:'ab_conv'::uuid, null::uuid, 'Bea accepts: the conversation is there');
select tests.act_as(:'ana_id');
select is(public.conversation_with(:'bea_id'), :'ab_conv'::uuid, 'the same one, from Ana''s side');
select is(
  (select row(kind, body, sender_id, client_id)::text from public.conversation_messages(:'ab_conv')),
  row('system', 'connected', null::uuid, null::uuid)::text,
  'opened by one system line, "connected", from nobody');
select is((select count(*)::int from public.conversations where id = :'ab_conv'), 1,
  'Ana reads the conversation row');

-- Declined, pending, withdrawn: none of them gets a conversation.
select tests.act_as(:'eva_id');
select public.request_connection(:'ana_id') as ea_conn \gset
select tests.act_as(:'ana_id');
select public.respond_connection(:'ea_conn', false);
select public.request_connection(:'dora_id') as ad_conn \gset
select public.request_connection(:'fia_id') as af_conn \gset
select public.withdraw_connection(:'af_conn');
reset role;
select is((select count(*)::int from public.conversations where connection_id in (:'ea_conn', :'ad_conn')), 0,
  'a declined and a pending request have no conversation');
select tests.act_as(:'ana_id');
select is(public.conversation_with(:'eva_id'), null, 'declined: none to open');
select is(public.conversation_with(:'dora_id'), null, 'pending: none');
select is(public.conversation_with(:'fia_id'), null, 'withdrawn: none');
select is(public.conversation_with(:'gaby_id'), null, 'a stranger: none');

-- ------------------------------------------------------------------ sending

select public.send_message(:'ab_conv', E'  Hallo Bea!\n ', 'aaaaaaaa-0000-4000-8000-000000000001') as m1 \gset
select is(
  (select row(kind, body, sender_id)::text from public.messages where id = (:'m1'::public.messages).id),
  row('text', 'Hallo Bea!', :'ana_id'::uuid)::text,
  'Ana writes to Bea: a text from her, trimmed');
select is((select array_agg(body) from public.conversation_messages(:'ab_conv')), array['Hallo Bea!', 'connected'],
  'written in the transaction that accepted, it still comes after the system line');
select is((public.send_message(:'ab_conv', 'Hallo Bea!', 'aaaaaaaa-0000-4000-8000-000000000001')).id,
  (:'m1'::public.messages).id, 'the same client_id again is the same message');
select is((select count(*)::int from public.messages where client_id = 'aaaaaaaa-0000-4000-8000-000000000001'), 1,
  'not a second one');
select throws_ok(format($$ select public.send_message(%L, '   ', gen_random_uuid()) $$, :'ab_conv'),
  '23514', 'message_empty', 'nothing but spaces is refused');
select throws_ok(format($$ select public.send_message(%L, %L, gen_random_uuid()) $$, :'ab_conv', repeat('x', 2001)),
  '23514', 'message_too_long', 'more than 2000 characters is refused');
select is(char_length((public.send_message(:'ab_conv', repeat('x', 2000), gen_random_uuid())).body), 2000,
  '2000 are fine');
select throws_ok(format($$ select public.send_message(%L, 'Hallo', null) $$, :'ab_conv'),
  '23514', 'message_client_id_required', 'a message without a client_id is refused');

select tests.act_as(:'bea_id');
select is((select body from public.messages where id = (:'m1'::public.messages).id), 'Hallo Bea!',
  'Bea reads it');
select public.send_message(:'ab_conv', 'Hallo Ana', 'bbbbbbbb-0000-4000-8000-000000000001') as m2 \gset
select tests.act_as(:'ana_id');
select isnt((public.send_message(:'ab_conv', 'Hallo', 'bbbbbbbb-0000-4000-8000-000000000001')).id,
  (:'m2'::public.messages).id, 'Bea''s client_id is Bea''s: Ana''s message with the same one is a new one, no clash');

-- ------------------------------------------------------- who may not send

select throws_ok(format($$ select public.send_message(%L, 'Hallo', gen_random_uuid()) $$, gen_random_uuid()),
  '23514', 'message_conversation_unavailable', 'into no conversation: refused');

select tests.act_as(:'cleo_id');
select throws_ok(format($$ select public.send_message(%L, 'Hallo', gen_random_uuid()) $$, :'ab_conv'),
  '23514', 'message_conversation_unavailable', 'a third member cannot write into Ana and Bea''s conversation');
select is((select count(*)::int from public.messages where conversation_id = :'ab_conv'), 0,
  'nor read a line of it');
select is((select count(*)::int from public.conversations where id = :'ab_conv'), 0, 'nor see that it exists');
select throws_ok(format($$ select * from public.conversation_messages(%L) $$, :'ab_conv'),
  '23514', 'message_conversation_unavailable', 'nor page through it');
select throws_ok(format($$ select public.mark_read(%L) $$, :'ab_conv'),
  '23514', 'message_conversation_unavailable', 'nor mark it read');
select is((select count(*)::int from public.conversation_info(:'ab_conv')), 0, 'nor learn who it is between');
select ok(not (public.inbox() -> 'conversations') @> jsonb_build_array(jsonb_build_object('conversation_id', :'ab_conv')),
  'it is not in her inbox');

-- A conversation left over from a pair that is no longer connected (pending
-- again, declined) is closed: the database checks the connection, not the row.
reset role;
insert into public.conversations (connection_id) values (:'ad_conn') returning id as ad_conv \gset
insert into public.conversations (connection_id) values (:'ea_conn') returning id as ea_conv \gset
select tests.act_as(:'ana_id');
select throws_ok(format($$ select public.send_message(%L, 'Hallo', gen_random_uuid()) $$, :'ad_conv'),
  '23514', 'message_conversation_unavailable', 'a pending pair cannot write');
select tests.act_as(:'dora_id');
select throws_ok(format($$ select public.send_message(%L, 'Hallo', gen_random_uuid()) $$, :'ad_conv'),
  '23514', 'message_conversation_unavailable', 'from either side');
select tests.act_as(:'eva_id');
select throws_ok(format($$ select public.send_message(%L, 'Hallo', gen_random_uuid()) $$, :'ea_conv'),
  '23514', 'message_conversation_unavailable', 'a declined pair cannot write');
select is((select count(*)::int from public.conversations where id = :'ea_conv'), 0, 'nor read it');

-- An unfinished member, even connected, is nobody to write to or from.
reset role;
select tests.connect(:'ana_id', :'inge_id') as ai_conv \gset
select tests.act_as(:'ana_id');
select throws_ok(format($$ select public.send_message(%L, 'Hallo', gen_random_uuid()) $$, :'ai_conv'),
  '23514', 'message_conversation_unavailable', 'to an unfinished member: refused');
select tests.act_as(:'inge_id');
select throws_ok(format($$ select public.send_message(%L, 'Hallo', gen_random_uuid()) $$, :'ai_conv'),
  '23514', 'message_conversation_unavailable', 'from one: refused');
select is((select count(*)::int from public.messages where conversation_id = :'ai_conv'), 0,
  'and she reads nothing of it');

-- ---------------------------------------------------------------- the limit

reset role;
select tests.connect(:'rita_id', :'sina_id') as rs_conv \gset
select tests.act_as(:'rita_id');
select is(
  (select count(*)::int from generate_series(1, 30) as n,
     lateral public.send_message(:'rs_conv', 'Nachricht ' || n,
       ('cccccccc-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid)),
  30, 'thirty messages in a minute go through');
select is(
  (select array_agg(body order by created_at desc, id desc) from public.conversation_messages(:'rs_conv')
    where kind = 'text'),
  (select array_agg('Nachricht ' || n order by n desc) from generate_series(1, 30) as n),
  'thirty written in one statement come back in the order they were written');
select is((select count(distinct created_at)::int from public.messages where conversation_id = :'rs_conv'), 31,
  'each at its own moment, the system line too');
select throws_ok(format($$ select public.send_message(%L, 'Noch eine', gen_random_uuid()) $$, :'rs_conv'),
  '23514', 'message_rate_limited', 'the thirty-first is refused');
select is((public.send_message(:'rs_conv', 'Nachricht 30', 'cccccccc-0000-4000-8000-000000000030')).body,
  'Nachricht 30', 'a retry of one already sent still answers: it is not a new message');
select tests.act_as(:'sina_id');
select isnt((public.send_message(:'rs_conv', 'Langsam!', gen_random_uuid())).id, null,
  'the limit is Rita''s, not the conversation''s');
reset role;
update public.messages set created_at = now() - interval '61 seconds' where sender_id = :'rita_id';
select tests.act_as(:'rita_id');
select isnt((public.send_message(:'rs_conv', 'Weiter', gen_random_uuid())).id, null,
  'a minute later she may write again');

-- --------------------------------------------------------------- mark_read

-- Bea has written once (m2) and Ana several times.
select tests.act_as(:'ana_id');
select is(
  ((select e from jsonb_array_elements(public.inbox() -> 'conversations') e
     where e ->> 'conversation_id' = :'ab_conv') ->> 'unread')::int,
  1, 'Ana has one unread: Bea''s; her own and the system line do not count');
select is(public.mark_read(:'ab_conv'), 1, 'Ana reads: one message marked');
select isnt((select read_at from public.messages where id = (:'m2'::public.messages).id), null,
  'Bea''s message is read');
select is((select count(*)::int from public.messages
            where conversation_id = :'ab_conv' and sender_id = :'ana_id' and read_at is not null), 0,
  'none of Ana''s own: she cannot mark them read for Bea');
select is((select read_at from public.messages where conversation_id = :'ab_conv' and kind = 'system'), null,
  'nor the system line');
select is(public.mark_read(:'ab_conv'), 0, 'reading again changes nothing');
select tests.act_as(:'bea_id');
select ok(
  ((select e from jsonb_array_elements(public.inbox() -> 'conversations') e
     where e ->> 'conversation_id' = :'ab_conv') ->> 'unread')::int >= 2,
  'Bea''s unread from Ana are still unread');

-- Up to a time: only what came before it.
reset role;
insert into public.messages (conversation_id, sender_id, body, client_id, created_at) values
  (:'ab_conv', :'bea_id', 'Früher', gen_random_uuid(), now() - interval '10 minutes'),
  (:'ab_conv', :'bea_id', 'Später', gen_random_uuid(), now() + interval '10 minutes');
select tests.act_as(:'ana_id');
select is(public.mark_read(:'ab_conv', now() - interval '5 minutes'), 1, 'read up to five minutes ago: one');
select is((select read_at from public.messages where conversation_id = :'ab_conv' and body = 'Später'), null,
  'the later one stays unread');

-- ------------------------------------------------------------------- paging

reset role;
select tests.connect(:'cleo_id', :'dora_id') as cd_conv \gset
insert into public.messages (conversation_id, sender_id, body, client_id, created_at)
select :'cd_conv', case when n % 2 = 0 then :'cleo_id'::uuid else :'dora_id'::uuid end,
       'Nummer ' || n, gen_random_uuid(), now() - interval '1 day' + n * interval '1 minute'
  from generate_series(1, 60) as n;
update public.messages set created_at = now() - interval '2 days' where conversation_id = :'cd_conv' and kind = 'system';
select tests.act_as(:'cleo_id');
select is((select count(*)::int from public.conversation_messages(:'cd_conv')), 50, 'a page is fifty');
select is((select body from public.conversation_messages(:'cd_conv') limit 1), 'Nummer 60', 'newest first');
select is(
  (select array_agg(body order by created_at desc)
     from public.conversation_messages(:'cd_conv',
            (select min(created_at) from public.conversation_messages(:'cd_conv')))),
  array['Nummer 10', 'Nummer 9', 'Nummer 8', 'Nummer 7', 'Nummer 6', 'Nummer 5', 'Nummer 4', 'Nummer 3',
        'Nummer 2', 'Nummer 1', 'connected'],
  'the next page: everything older, down to the system line');
select is(
  (select array_agg(body order by created_at desc)
     from public.conversation_messages(:'cd_conv', null, 50, now() - interval '1 day' + interval '57 minutes')),
  array['Nummer 60', 'Nummer 59', 'Nummer 58'], 'after a time: only what came since');

-- --------------------------------------------------------------------- inbox

-- Ana: connected with Bea (and Inge, who is unfinished), asked by Gaby,
-- asking Dora, asking Hana who declined, declined Eva.
select tests.act_as(:'gaby_id');
select public.request_connection(:'ana_id') as ga_conn \gset
select tests.act_as(:'ana_id');
select public.request_connection(:'hana_id') as ah_conn \gset
select tests.act_as(:'hana_id');
select public.respond_connection(:'ah_conn', false);
select tests.act_as(:'ana_id');

select ok((public.inbox() -> 'incoming') @> jsonb_build_array(jsonb_build_object(
  'connection_id', :'ga_conn', 'member_id', :'gaby_id', 'name', 'Gaby', 'city', 'Leipzig')),
  'incoming: Gaby, with her name and city and the id to answer');
select ok((public.inbox() -> 'outgoing') @> jsonb_build_array(
  jsonb_build_object('connection_id', :'ad_conn', 'member_id', :'dora_id', 'name', 'Dora'),
  jsonb_build_object('connection_id', :'ah_conn', 'member_id', :'hana_id', 'name', 'Hana')),
  'outgoing: Dora, and Hana, whose decline Ana never sees');
select ok(not (public.inbox() -> 'incoming') @> jsonb_build_array(jsonb_build_object('member_id', :'eva_id')),
  'Eva, whom Ana declined, is gone from her requests');
select ok(not (public.inbox() -> 'outgoing') @> jsonb_build_array(jsonb_build_object('member_id', :'fia_id')),
  'Fia, whom she asked and withdrew, too');
select ok(not (public.inbox() -> 'conversations') @> jsonb_build_array(jsonb_build_object('member_id', :'inge_id')),
  'an unfinished member''s conversation is not listed');
select is(
  (select row(e ->> 'member_id', e ->> 'name', e ->> 'last_kind', e ->> 'last_body', (e ->> 'last_mine')::boolean)::text
     from jsonb_array_elements(public.inbox() -> 'conversations') e where e ->> 'conversation_id' = :'ab_conv'),
  row(:'bea_id', 'Bea', 'text', 'Später', false)::text,
  'the conversation with Bea: her face, and her latest line, not Ana''s');
select is((public.inbox() ->> 'unread_total')::int,
  (select sum((e ->> 'unread')::int)::int from jsonb_array_elements(public.inbox() -> 'conversations') e),
  'unread_total adds the conversations up');
select is((select row(unread_total, incoming_requests)::text from public.inbox_summary()),
  row((public.inbox() ->> 'unread_total')::int, 1)::text,
  'the summary agrees: one unread from Bea, one request from Gaby');

select tests.act_as(:'hana_id');
select ok(not (public.inbox() -> 'incoming') @> jsonb_build_array(jsonb_build_object('member_id', :'ana_id')),
  'Hana, who declined, sees no request from Ana');

-- Ordered by last activity: Ana's conversation with Bea moves above a newer one
-- as soon as something is said in it.
reset role;
select tests.connect(:'ana_id', :'jana_id') is not null;
update public.conversations set last_message_at = now() + interval '1 hour'
 where connection_id = (select id from public.connections where requester_id = :'ana_id' and addressee_id = :'jana_id');
select tests.act_as(:'ana_id');
select is((public.inbox() -> 'conversations' -> 0 ->> 'member_id'), :'jana_id', 'the newest activity first');
reset role;
insert into public.messages (conversation_id, sender_id, body, client_id, created_at)
  values (:'ab_conv', :'bea_id', 'Und jetzt?', gen_random_uuid(), now() + interval '2 hours');
select tests.act_as(:'ana_id');
select is((public.inbox() -> 'conversations' -> 0 ->> 'member_id'), :'bea_id', 'a new message moves it up');

select is((select row(member_id, name)::text from public.conversation_info(:'ab_conv')),
  row(:'bea_id'::uuid, 'Bea')::text, 'conversation_info: who it is with');

select * from finish();
rollback;
