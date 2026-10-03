-- Blocking (#19):
--   supabase test db
--
-- As real members: a block makes the two invisible to each other in both
-- directions, whoever blocked whom, on every read path (profiles, books,
-- weekend links, the map, the profile sheet, connection state, connect
-- requests, the inbox and its counts, conversations, messages, sending,
-- reading, realtime). The member who was blocked can never tell from anything
-- she may call: she reads no block rows, every refusal is the neutral one she
-- would get for a member who is gone, and no event reaches her. Pending
-- requests between the two are withdrawn; an accepted pair's conversation is
-- kept, hidden while the block stands and back as it was after unblocking.
-- Counts are of named rows only.

begin;
select plan(66);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('BLOCKS', 'block tests', 50);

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
  values ('b10cb10c-0000-4000-8000-000000000001', 'Blockwochenende', '2026-05-01', '2026-05-03', 'Eifel');

create or replace function tests.member(p_name text)
returns uuid language plpgsql as $$
declare v_id uuid;
begin
  v_id := tests.signup(lower(p_name) || '-' || gen_random_uuid() || '@example.com',
                       jsonb_build_object('name', p_name, 'invite_code', 'BLOCKS'));
  update public.profiles
     set birth_date = '1985-06-15', city = 'Leipzig', lat = 51.3397, lng = 12.3731, genres = array['lyrik']
   where id = v_id;
  insert into public.profile_weekends (profile_id, weekend_id)
    values (v_id, 'b10cb10c-0000-4000-8000-000000000001');
  insert into public.books (profile_id, kind, position, title) values (v_id, 'top', 1, 'Emma');
  update public.profiles set completed_at = now() where id = v_id;
  return v_id;
end;
$$;

-- Everything one member can see of another, through every path a member has.
-- Each is a boolean "she is there"; a block must turn all of them false.
create or replace function tests.sees(p_other uuid)
returns table (path text, visible boolean) language sql as $$
  values
    ('profiles',         exists (select 1 from public.profiles where id = p_other)),
    ('books',            exists (select 1 from public.books where profile_id = p_other)),
    ('profile_weekends', exists (select 1 from public.profile_weekends where profile_id = p_other)),
    ('map',              exists (select 1 from public.map_members() where id = p_other)),
    ('profile sheet',    exists (select 1 from public.member_profile(p_other))),
    ('member_visible',   public.member_visible(p_other));
$$;

create or replace function tests.in_inbox(p_other uuid)
returns boolean language sql as $$
  select exists (select 1 from jsonb_array_elements(public.inbox() -> 'conversations') e
                  where e ->> 'member_id' = p_other::text)
      or exists (select 1 from jsonb_array_elements(public.inbox() -> 'incoming') e
                  where e ->> 'member_id' = p_other::text)
      or exists (select 1 from jsonb_array_elements(public.inbox() -> 'outgoing') e
                  where e ->> 'member_id' = p_other::text);
$$;

-- Events on a member's topic about a member, sent in this test.
create or replace function tests.events(p_member uuid, p_about uuid)
returns integer language sql as $$
  select count(*)::int from realtime.messages
   where topic = public.member_topic(p_member)
     and (payload ->> 'member_id' = p_about::text or payload ->> 'sender_id' = p_about::text);
$$;

select tests.member('Ana')  as ana_id \gset
select tests.member('Bea')  as bea_id \gset
select tests.member('Cleo') as cleo_id \gset
select tests.member('Dora') as dora_id \gset
select tests.member('Eva')  as eva_id \gset
grant usage on schema tests to authenticated;
grant execute on all functions in schema tests to authenticated;

-- Ana and Bea are connected and have talked; Cleo has asked Ana; Ana has asked Dora.
select tests.act_as(:'ana_id');
select public.request_connection(:'bea_id') as ab_conn \gset
select public.request_connection(:'dora_id') as ad_conn \gset
select tests.act_as(:'bea_id');
select public.respond_connection(:'ab_conn', true);
select public.conversation_with(:'ana_id') as ab_conv \gset
select public.send_message(:'ab_conv', 'Hallo Ana', gen_random_uuid());
select tests.act_as(:'ana_id');
select public.send_message(:'ab_conv', 'Hallo Bea', gen_random_uuid());
select tests.act_as(:'cleo_id');
select public.request_connection(:'ana_id') as ca_conn \gset

-- ------------------------------------------------------------ the table

select tests.act_as(:'ana_id');
select throws_ok(
  format($$ insert into public.blocks (blocker_id, blocked_id) values (%L, %L) $$, :'ana_id', :'bea_id'),
  '42501', null, 'a member cannot write a block herself');
select ok(not has_function_privilege('authenticated', 'public.blocked_between(uuid, uuid)', 'execute'),
  'nor ask the database whether two members block each other');
select ok(not has_function_privilege('authenticated', 'public.visible_between(uuid, uuid)', 'execute'),
  'nor ask the one rule about a pair');
select ok(not has_function_privilege('anon', 'public.block_member(uuid)', 'execute'), 'a visitor cannot block');
select throws_ok(format($$ select public.block_member(%L) $$, :'ana_id'), '23514', 'block_self',
  'nobody blocks herself');
select throws_ok(format($$ select public.block_member(%L) $$, gen_random_uuid()), '23514',
  'block_member_unavailable', 'nor somebody who does not exist');

-- Before: everything is there, both ways.
select is((select bool_and(visible) from tests.sees(:'bea_id')), true, 'before: Ana sees Bea everywhere');
select ok(tests.in_inbox(:'bea_id'), 'and has her conversation in the inbox');

-- ----------------------------------------------------------- Ana blocks Bea

reset role;
select tests.events(:'bea_id', :'ana_id') as bea_heard \gset
select tests.act_as(:'ana_id');
select public.block_member(:'bea_id');
select lives_ok(format($$ select public.block_member(%L) $$, :'bea_id'), 'blocking twice is harmless');

select is((select count(*)::int from public.blocks where blocker_id = :'ana_id' and blocked_id = :'bea_id'), 1,
  'Ana reads her block');
select is((select array_agg(member_id) from public.my_blocks()), array[:'bea_id'::uuid],
  'and lists it');
select is((select name from public.my_blocks() where member_id = :'bea_id'), 'Bea', 'Bea''s name');

-- Ana's side: Bea is gone.
select is((select array_agg(path order by path) from tests.sees(:'bea_id') where visible), null::text[],
  'Ana sees Bea nowhere: no profile, books, weekends, map, sheet');
select is((select row(state, connection_id)::text from public.connection_state(:'bea_id')),
  row('none', null::uuid)::text, 'their connection reads none');
select ok(not tests.in_inbox(:'bea_id'), 'the conversation is gone from Ana''s inbox');
select is(public.conversation_with(:'bea_id'), null, 'Nachricht leads nowhere');
select is((select count(*)::int from public.conversations where id = :'ab_conv'), 0, 'the row is hidden');
select is((select count(*)::int from public.messages where conversation_id = :'ab_conv'), 0, 'its messages too');
select is((select count(*)::int from public.connections where id = :'ab_conn'), 0, 'and the connection row');
select is((select count(*)::int from public.conversation_info(:'ab_conv')), 0, 'nobody at the other end');
select throws_ok(format($$ select * from public.conversation_messages(%L) $$, :'ab_conv'),
  '23514', 'message_conversation_unavailable', 'no paging through it');
select throws_ok(format($$ select public.send_message(%L, 'Hallo?', gen_random_uuid()) $$, :'ab_conv'),
  '23514', 'message_conversation_unavailable', 'no writing into it');
select throws_ok(format($$ select public.mark_read(%L) $$, :'ab_conv'),
  '23514', 'message_conversation_unavailable', 'no reading it');
select throws_ok(format($$ select public.request_connection(%L) $$, :'bea_id'),
  '23514', 'connection_member_unavailable', 'and no asking her');

-- Bea's side: exactly the same, and nothing says why.
select tests.act_as(:'bea_id');
select is((select array_agg(path order by path) from tests.sees(:'ana_id') where visible), null::text[],
  'Bea sees Ana nowhere either (symmetric)');
select is((select row(state, connection_id)::text from public.connection_state(:'ana_id')),
  row('none', null::uuid)::text, 'their connection reads none for her too');
select ok(not tests.in_inbox(:'ana_id'), 'the conversation is gone from Bea''s inbox');
select is(public.conversation_with(:'ana_id'), null, 'Nachricht leads nowhere');
select is((select count(*)::int from public.conversations where id = :'ab_conv'), 0, 'the row is hidden');
select is((select count(*)::int from public.messages where conversation_id = :'ab_conv'), 0, 'its messages too');
select is((select count(*)::int from public.connections where id = :'ab_conn'), 0, 'and the connection row');
select throws_ok(format($$ select public.send_message(%L, 'Ana?', gen_random_uuid()) $$, :'ab_conv'),
  '23514', 'message_conversation_unavailable',
  'sending is refused with the same neutral key as for a conversation that does not exist');
select throws_ok(format($$ select public.share_phone(%L, gen_random_uuid()) $$, :'ab_conv'),
  '23514', 'message_conversation_unavailable', 'as is sharing her number');
select throws_ok(format($$ select public.request_connection(%L) $$, :'ana_id'),
  '23514', 'connection_member_unavailable', 'asking Ana reads like asking a member who is gone');
select is((select count(*)::int from public.blocks where blocked_id = :'bea_id'), 0,
  'Bea reads no block naming her');
select is((select count(*)::int from public.my_blocks()), 0, 'her own list is empty');
select is((select unread_total from public.inbox_summary()), 0, 'no unread count from the hidden conversation');
reset role;
select is(tests.events(:'bea_id', :'ana_id'), :'bea_heard'::int, 'and no event on her channel said anything');

-- A third member is untouched.
select tests.act_as(:'eva_id');
select is((select bool_and(visible) from tests.sees(:'ana_id')), true, 'Eva still sees Ana');
select is((select bool_and(visible) from tests.sees(:'bea_id')), true, 'and Bea');

-- ------------------------------------------------- pending requests, withdrawn

-- Cleo asked Ana, Ana asked Dora; Ana blocks both.
select tests.act_as(:'ana_id');
select public.block_member(:'cleo_id');
select public.block_member(:'dora_id');
reset role;
select is((select count(*)::int from public.connections where id in (:'ca_conn', :'ad_conn')), 0,
  'the pending requests between them are gone, whoever asked');
select is(tests.events(:'cleo_id', :'ana_id'), 1,
  'Cleo hears nothing of it (her one event is her own request going out)');
select is(tests.events(:'dora_id', :'ana_id'), 1,
  'nor does Dora (her one event is Ana''s request coming in)');
select ok(exists (select 1 from realtime.messages
                where topic = public.member_topic(:'ana_id') and event = 'inbox.changed'
                  and payload ->> 'member_id' = :'cleo_id' and payload ->> 'state' = 'none'),
  'Ana''s own devices hear Cleo gone');

select tests.act_as(:'cleo_id');
select ok(not tests.in_inbox(:'ana_id'), 'Cleo''s request to Ana is gone from her outgoing');
select is((select state from public.connection_state(:'ana_id')), 'none', 'she reads none');
select tests.act_as(:'dora_id');
select ok(not tests.in_inbox(:'ana_id'), 'Ana''s request is gone from Dora''s incoming');
select is((select incoming_requests from public.inbox_summary()), 0, 'and from her tab dot');
select throws_ok(format($$ select public.respond_connection(%L, true) $$, :'ad_conn'),
  'P0002', 'connection_not_found', 'accepting it now finds nothing, like a withdrawn request');

-- --------------------------------------------- no event crosses a block

-- Even a line the database writes itself into a hidden conversation goes to
-- nobody: the broadcast asks the block too.
reset role;
insert into public.messages (conversation_id, sender_id, kind, body, client_id)
  values (:'ab_conv', :'bea_id', 'text', 'durch die Wand', gen_random_uuid())
  returning id as wall_id \gset
select is((select count(*)::int from realtime.messages where event = 'message.new' and payload ->> 'id' = :'wall_id'),
  0, 'no message.new across a block, to either of them');
delete from public.messages where id = :'wall_id';

-- -------------------------------------------- blocked both ways, then lifted

-- Bea blocks Ana back: allowed (refusing would tell her she was blocked).
select tests.act_as(:'bea_id');
select lives_ok(format($$ select public.block_member(%L) $$, :'ana_id'), 'Bea can block Ana back');
reset role;
select tests.events(:'bea_id', :'ana_id') as bea_heard \gset
select tests.act_as(:'ana_id');
select public.unblock_member(:'bea_id');
reset role;
select is(tests.events(:'bea_id', :'ana_id'), :'bea_heard'::int, 'Ana unblocks: Bea hears nothing of it');
select tests.act_as(:'ana_id');
select is((select count(*)::int from public.blocks where blocked_id = :'bea_id'), 0, 'Ana''s block is lifted');
select is((select array_agg(path order by path) from tests.sees(:'bea_id') where visible), null::text[],
  'while Bea''s block stands, Ana still sees nothing of her');
select ok(not tests.in_inbox(:'bea_id'), 'nor the conversation');
select is((select state from public.connection_state(:'bea_id')), 'none', 'and reads none');
select tests.act_as(:'bea_id');
select public.unblock_member(:'ana_id');
select lives_ok(format($$ select public.unblock_member(%L) $$, :'ana_id'), 'unblocking twice is harmless');
select lives_ok(format($$ select public.unblock_member(%L) $$, :'eva_id'),
  'as is unblocking somebody never blocked');

-- ------------------------------------------------------- unblock restores

select is((select bool_and(visible) from tests.sees(:'ana_id')), true, 'Bea sees Ana everywhere again');
select ok(tests.in_inbox(:'ana_id'), 'the conversation is back in her inbox');
select is((select array_agg(body order by created_at) from public.conversation_messages(:'ab_conv')),
  array['connected', 'Hallo Ana', 'Hallo Bea'], 'with its whole history');
select is((select row(state, connection_id)::text from public.connection_state(:'ana_id')),
  row('connected', :'ab_conn'::uuid)::text, 'still connected, same connection');
select tests.act_as(:'ana_id');
select is((select bool_and(visible) from tests.sees(:'bea_id')), true, 'and Ana sees Bea again (symmetric)');
select (public.send_message(:'ab_conv', 'Wieder da', gen_random_uuid())).id as back_id \gset
reset role;
select ok(exists (select 1 from realtime.messages
                   where topic = public.member_topic(:'bea_id') and event = 'message.new'
                     and payload ->> 'id' = :'back_id'),
  'Ana can write again, and Bea gets it live');

-- Cleo's request was withdrawn by the block: after unblocking, either may ask afresh.
select tests.act_as(:'ana_id');
select public.unblock_member(:'cleo_id');
select tests.act_as(:'cleo_id');
select is((select state from public.connection_state(:'ana_id')), 'none', 'Cleo and Ana start from nothing');
select lives_ok(format($$ select public.request_connection(%L) $$, :'ana_id'), 'and Cleo may ask again');

select * from finish();
rollback;
