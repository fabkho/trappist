-- Chat list state, part 1 (docs/plans/chat-list-and-communities.md, L3/L4, M-B):
--   supabase test db
--
-- conversation_states is a member's own pin (1:1 and group/community) and her own hide (1:1 only): no direct table
-- grant, RLS on, FKs cascade, no row with both times null, the FK index on conversation_id. The three RPCs gate on
-- the caller (anonymous, hidden caller), the conversation kind (active group member, or conversation_party for a
-- 1:1, departed read-only chats included), keep the other state column, delete the row when both are null, are
-- idempotent, never touch message receipts, and announce conversation.state to the caller's own topic only.

begin;
select plan(60);

create schema if not exists tests;

insert into public.invite_codes (code, label, max_uses) values ('CHATLIST', 'chat list state tests', 50);

create or replace function tests.member(p_name text, p_complete boolean default true)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          lower(p_name) || '-' || v_id || '@example.com',
          jsonb_build_object('terms_accepted', true, 'invite_code', 'CHATLIST', 'name', p_name),
          now(), now(), now());
  update public.profiles
     set birth_date = '1985-06-15', city = 'Leipzig', lat = 51.3397, lng = 12.3731, genres = array['lyrik']
   where id = v_id;
  insert into public.books (profile_id, kind, position, title) values (v_id, 'top', 1, 'Emma');
  if p_complete then
    update public.profiles set completed_at = now() where id = v_id;
  end if;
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

-- Events on a member's topic, by kind and about which conversation, sent in this test.
create or replace function tests.events(p_member uuid, p_event text, p_conv uuid)
returns integer language sql as $$
  select count(*)::int from realtime.messages
   where topic = public.member_topic(p_member) and event = p_event and payload ->> 'conversation_id' = p_conv::text;
$$;

grant usage on schema tests to authenticated;
grant execute on all functions in schema tests to authenticated;

select tests.member('Ana')  as ana \gset
select tests.member('Bea')  as bea \gset
select tests.member('Cleo') as cleo \gset
select tests.member('Dora') as dora \gset
select tests.member('Eva')  as eva \gset
select tests.member('Fay')  as fay \gset
select tests.member('Zoe')  as zoe \gset

select tests.connect(:'ana', :'bea') as d \gset
select tests.connect(:'cleo', :'dora') as cd \gset
select tests.connect(:'eva', :'fay') as df \gset
-- Keep the connection ids for the departed-chat case.
select connection_id as c_df from public.conversations where id = :'df' \gset

select tests.act_as(:'ana');
select public.create_group('Liste', array[:'bea', :'cleo']::uuid[], gen_random_uuid()) as g \gset
reset role;

-- One unread message from Bea to Ana in the direct chat (receipts must survive a hide).
select tests.act_as(:'bea');
select (public.send_message(:'d', 'Hallo', gen_random_uuid())).id as m1 \gset
reset role;

-- ------------------------------------------------------------- table shape and grants

select is(to_regclass('public.conversation_states')::text, 'conversation_states', 'conversation_states exists');

select is((select c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relname = 'conversation_states'),
  true, 'row level security is on');

select is(
  (select coalesce(string_agg(r.role || ':' || p.priv, ', ' order by r.role, p.priv), '')
     from pg_class c
     join pg_namespace n on n.oid = c.relnamespace
     cross join unnest(array['anon', 'authenticated']) r(role)
     cross join unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) p(priv)
    where n.nspname = 'public' and c.relname = 'conversation_states'
      and has_table_privilege(r.role, c.oid, p.priv)),
  '', 'neither anon nor authenticated holds a table privilege');

select throws_ok(
  format($$ insert into public.conversation_states (member_id, conversation_id, pinned_at, hidden_at)
            values (%L, %L, null, null) $$, :'ana', :'d'),
  '23514', null, 'a state row needs a pin or a hide');

select is(
  (select string_agg(c.relname || ' (' || cols || ')', ', ' order by c.relname)
     from pg_index i
     join pg_class c on c.oid = i.indexrelid
     join pg_class t on t.oid = i.indrelid
     join pg_namespace n on n.oid = c.relnamespace
     cross join lateral (
       select string_agg(a.attname, ', ' order by k.ord) as cols
         from unnest(i.indkey::int2[]) with ordinality as k(attnum, ord)
         join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum) x
    where n.nspname = 'public' and t.relname = 'conversation_states' and x.cols = 'conversation_id'),
  'conversation_states_conversation_idx (conversation_id)', 'the foreign key conversation_id has its own index');

select tests.act_as(:'ana');
select throws_ok($$ select count(*) from public.conversation_states $$, '42501', null,
  'a member does not read the table directly');
reset role;

-- Conversation deletion cascades.
insert into public.conversations (kind) values ('host') returning id as cv_cascade \gset
insert into public.conversation_states (member_id, conversation_id, pinned_at) values (:'ana', :'cv_cascade', now());
delete from public.conversations where id = :'cv_cascade';
select is((select count(*)::int from public.conversation_states where conversation_id = :'cv_cascade'), 0,
  'deleting the conversation removes its state rows');

-- Profile deletion cascades.
insert into public.conversation_states (member_id, conversation_id, hidden_at) values (:'zoe', :'d', now());
delete from auth.users where id = :'zoe';
select is((select count(*)::int from public.conversation_states where member_id = :'zoe'), 0,
  'deleting the profile removes her state rows');

-- ------------------------------------------------------------- direct chat: pin, unpin

select tests.act_as(:'ana');
select public.set_conversation_pin(:'d', true);
reset role;

select is(
  (select row(pinned_at is not null, hidden_at is not null)::text
     from public.conversation_states where member_id = :'ana' and conversation_id = :'d'),
  '(t,f)', 'pinning a direct chat writes pinned_at and no hidden_at');
select is(
  (select payload - 'id' from realtime.messages
    where topic = public.member_topic(:'ana') and event = 'conversation.state'
      and payload ->> 'conversation_id' = :'d'),
  jsonb_build_object('conversation_id', :'d', 'pinned', true, 'hidden', false),
  'pinning announces conversation.state {conversation_id, pinned, hidden} on her own topic');
select is(tests.events(:'bea', 'conversation.state', :'d'), 0, 'and not on the other member''s topic');
select is((select count(*)::int from public.conversation_states
            where member_id = :'bea' and conversation_id = :'d'), 0, 'the other member keeps no state row');

select tests.act_as(:'ana');
select public.set_conversation_pin(:'d', true);
reset role;
select is((select count(*)::int from public.conversation_states
            where member_id = :'ana' and conversation_id = :'d'), 1, 'pinning twice leaves one row');
select is(tests.events(:'ana', 'conversation.state', :'d'), 2, 'and sends one conversation.state per call');

select tests.act_as(:'ana');
select public.set_conversation_pin(:'d', false);
reset role;
select is((select count(*)::int from public.conversation_states
            where member_id = :'ana' and conversation_id = :'d'), 0, 'unpinning deletes the all-null row');
select is(
  (select count(*)::int from realtime.messages
    where topic = public.member_topic(:'ana') and event = 'conversation.state'
      and payload - 'id' = jsonb_build_object('conversation_id', :'d', 'pinned', false, 'hidden', false)),
  1, 'unpinning announces pinned false, hidden false');

select tests.act_as(:'ana');
select lives_ok(format($$ select public.set_conversation_pin(%L, false) $$, :'d'),
  'unpinning an unpinned chat is a no-op');
reset role;
select is((select count(*)::int from public.conversation_states
            where member_id = :'ana' and conversation_id = :'d'), 0, 'and leaves no row');
select is(
  (select count(*)::int from realtime.messages
    where topic = public.member_topic(:'ana') and event = 'conversation.state'
      and payload - 'id' = jsonb_build_object('conversation_id', :'d', 'pinned', false, 'hidden', false)),
  2, 'still one conversation.state for the no-op call');

-- ------------------------------------------------------------- direct chat: hide, pin, unhide

select tests.act_as(:'ana');
select public.hide_conversation(:'d');
reset role;

select is(
  (select row(pinned_at is not null, hidden_at is not null)::text
     from public.conversation_states where member_id = :'ana' and conversation_id = :'d'),
  '(f,t)', 'hiding a direct chat writes hidden_at and no pinned_at');
select is(
  (select count(*)::int from realtime.messages
    where topic = public.member_topic(:'ana') and event = 'conversation.state'
      and payload - 'id' = jsonb_build_object('conversation_id', :'d', 'pinned', false, 'hidden', true)),
  1, 'hiding announces pinned false, hidden true');
select is((select read_at from public.messages where id = :'m1'), null,
  'hiding never touches message receipts');

select hidden_at::text as h_before from public.conversation_states
 where member_id = :'ana' and conversation_id = :'d' \gset

select tests.act_as(:'ana');
select public.hide_conversation(:'d');
reset role;
select is(
  (select count(*)::int from realtime.messages
    where topic = public.member_topic(:'ana') and event = 'conversation.state'
      and payload - 'id' = jsonb_build_object('conversation_id', :'d', 'pinned', false, 'hidden', true)),
  2, 'hiding again is idempotent on the row and announces again');

select tests.act_as(:'ana');
select public.set_conversation_pin(:'d', true);
reset role;
select is(
  (select row(pinned_at is not null, hidden_at is not null)::text
     from public.conversation_states where member_id = :'ana' and conversation_id = :'d'),
  '(t,t)', 'pinning a hidden chat sets pinned_at beside hidden_at');
select is(
  (select hidden_at::text from public.conversation_states where member_id = :'ana' and conversation_id = :'d'),
  :'h_before', 'pinning keeps hidden_at');
select is(
  (select count(*)::int from realtime.messages
    where topic = public.member_topic(:'ana') and event = 'conversation.state'
      and payload - 'id' = jsonb_build_object('conversation_id', :'d', 'pinned', true, 'hidden', true)),
  1, 'announces pinned true, hidden true');

select tests.act_as(:'ana');
select public.set_conversation_pin(:'d', false);
reset role;
select is(
  (select row(pinned_at is not null, hidden_at is not null)::text
     from public.conversation_states where member_id = :'ana' and conversation_id = :'d'),
  '(f,t)', 'unpinning a hidden chat keeps the row for hidden_at');

select tests.act_as(:'ana');
select public.unhide_conversation(:'d');
reset role;
select is((select count(*)::int from public.conversation_states
            where member_id = :'ana' and conversation_id = :'d'), 0, 'unhiding the last state deletes the row');
select is(
  (select count(*)::int from realtime.messages
    where topic = public.member_topic(:'ana') and event = 'conversation.state'
      and payload - 'id' = jsonb_build_object('conversation_id', :'d', 'pinned', false, 'hidden', false)),
  3, 'unhiding announces pinned false, hidden false');

-- Hide keeps a pin, and unhiding keeps a pin too.
select tests.act_as(:'ana');
select public.set_conversation_pin(:'d', true);
reset role;
select pinned_at::text as p_before from public.conversation_states
 where member_id = :'ana' and conversation_id = :'d' \gset
select tests.act_as(:'ana');
select public.hide_conversation(:'d');
reset role;
select is(
  (select row(pinned_at is not null, hidden_at is not null)::text
     from public.conversation_states where member_id = :'ana' and conversation_id = :'d'),
  '(t,t)', 'hiding a pinned chat keeps both');
select is(
  (select pinned_at::text from public.conversation_states where member_id = :'ana' and conversation_id = :'d'),
  :'p_before', 'hiding keeps pinned_at');
select is(
  (select count(*)::int from realtime.messages
    where topic = public.member_topic(:'ana') and event = 'conversation.state'
      and payload - 'id' = jsonb_build_object('conversation_id', :'d', 'pinned', true, 'hidden', true)),
  2, 'announces pinned true, hidden true again');

select tests.act_as(:'ana');
select public.unhide_conversation(:'d');
reset role;
select is(
  (select row(pinned_at is not null, hidden_at is not null)::text
     from public.conversation_states where member_id = :'ana' and conversation_id = :'d'),
  '(t,f)', 'unhiding a pinned chat keeps the row for pinned_at');

select tests.act_as(:'ana');
select public.set_conversation_pin(:'d', false);
reset role;
select is((select count(*)::int from public.conversation_states
            where member_id = :'ana' and conversation_id = :'d'), 0, 'unpinning it after all leaves no row');

-- ------------------------------------------------------------- group pin, unpin

select tests.act_as(:'bea');
select public.set_conversation_pin(:'g', true);
reset role;
select is(
  (select row(pinned_at is not null, hidden_at is not null)::text
     from public.conversation_states where member_id = :'bea' and conversation_id = :'g'),
  '(t,f)', 'a group member pins the group');
select is(
  (select payload - 'id' from realtime.messages
    where topic = public.member_topic(:'bea') and event = 'conversation.state'
      and payload ->> 'conversation_id' = :'g'),
  jsonb_build_object('conversation_id', :'g', 'pinned', true, 'hidden', false),
  'the group pin announces conversation.state on her own topic');
select is(tests.events(:'ana', 'conversation.state', :'g'), 0,
  'and not to the other group members');

select tests.act_as(:'bea');
select public.set_conversation_pin(:'g', true);
reset role;
select is((select count(*)::int from public.conversation_states
            where member_id = :'bea' and conversation_id = :'g'), 1, 'pinning a group twice leaves one row');
select is(
  (select count(*)::int from realtime.messages
    where topic = public.member_topic(:'bea') and event = 'conversation.state'
      and payload - 'id' = jsonb_build_object('conversation_id', :'g', 'pinned', true, 'hidden', false)),
  2, 'one conversation.state per call');

select tests.act_as(:'bea');
select public.set_conversation_pin(:'g', false);
reset role;
select is((select count(*)::int from public.conversation_states
            where member_id = :'bea' and conversation_id = :'g'), 0, 'unpinning the group deletes the row');
select tests.act_as(:'bea');
select lives_ok(format($$ select public.set_conversation_pin(%L, false) $$, :'g'),
  'unpinning an unpinned group is a no-op');
reset role;
select is((select count(*)::int from public.conversation_states
            where member_id = :'bea' and conversation_id = :'g'), 0, 'and leaves no row');

-- ------------------------------------------------------------- gates

-- Hide/unhide are direct chats only: a group member must leave instead.
select tests.act_as(:'bea');
select throws_ok(format($$ select public.hide_conversation(%L) $$, :'g'),
  'group_leave_required', 'a group member cannot hide a group');
select throws_ok(format($$ select public.unhide_conversation(%L) $$, :'g'),
  'group_leave_required', 'nor unhide one');
-- A stranger on a direct chat gets the conversation gate refusal.
select throws_ok(format($$ select public.set_conversation_pin(%L, true) $$, :'cd'),
  'message_conversation_unavailable', 'a stranger cannot pin a direct chat');
select throws_ok(format($$ select public.hide_conversation(%L) $$, :'cd'),
  'message_conversation_unavailable', 'nor hide it');
reset role;

-- A departed read-only 1:1 chat stays usable for its remaining member.
delete from public.connections where id = :'c_df';
select is((select public.conversation_departed(c) from public.conversations c where c.id = :'df'),
  true, 'the direct chat with a deleted connection is departed');
select tests.act_as(:'eva');
select lives_ok(format($$ select public.set_conversation_pin(%L, true) $$, :'df'),
  'a departed direct chat can still be pinned');
select lives_ok(format($$ select public.hide_conversation(%L) $$, :'df'),
  'and hidden');
reset role;
select is(
  (select row(pinned_at is not null, hidden_at is not null)::text
     from public.conversation_states where member_id = :'eva' and conversation_id = :'df'),
  '(t,t)', 'both state columns are set on the departed chat');

-- A hidden caller is refused before any conversation gate.
reset role;
select set_config('request.jwt.claims', '', true);
update public.accounts set role = 'admin', hidden = true where id = :'eva';
select tests.act_as(:'eva');
select throws_ok(format($$ select public.set_conversation_pin(%L, true) $$, :'d'),
  'group_member_hidden', 'a hidden caller cannot pin');
select throws_ok(format($$ select public.hide_conversation(%L) $$, :'d'),
  'group_member_hidden', 'nor hide');
reset role;
select set_config('request.jwt.claims', '', true);
update public.accounts set role = 'member', hidden = false where id = :'eva';

-- Removed and left group members are refused.
select tests.act_as(:'ana');
select public.remove_group_member(:'g', :'cleo');
reset role;
select tests.act_as(:'cleo');
select throws_ok(format($$ select public.set_conversation_pin(%L, true) $$, :'g'),
  'group_unavailable', 'a removed group member cannot pin the group');
reset role;
select tests.act_as(:'bea');
select public.leave_group(:'g');
reset role;
select tests.act_as(:'bea');
select throws_ok(format($$ select public.set_conversation_pin(%L, true) $$, :'g'),
  'group_unavailable', 'a member who left cannot pin the group');
reset role;

-- Anonymous callers: no claims, or the anon role.
select tests.act_as(null);
select throws_ok(format($$ select public.set_conversation_pin(%L, true) $$, :'d'),
  'not_signed_in', 'nobody signed in cannot pin');
select throws_ok(format($$ select public.hide_conversation(%L) $$, :'d'),
  'not_signed_in', 'nor hide');
reset role;
set local role anon;
select throws_ok(format($$ select public.set_conversation_pin(%L, true) $$, :'d'),
  '42501', null, 'anon cannot call the pin RPC');
reset role;

-- ------------------------------------------------------------- function grants

select ok(has_function_privilege('authenticated', 'public.set_conversation_pin(uuid,boolean)', 'execute')
          and not has_function_privilege('anon', 'public.set_conversation_pin(uuid,boolean)', 'execute'),
  'set_conversation_pin is for authenticated, not anon');
select ok(has_function_privilege('authenticated', 'public.hide_conversation(uuid)', 'execute')
          and not has_function_privilege('anon', 'public.hide_conversation(uuid)', 'execute'),
  'hide_conversation is for authenticated, not anon');
select ok(has_function_privilege('authenticated', 'public.unhide_conversation(uuid)', 'execute')
          and not has_function_privilege('anon', 'public.unhide_conversation(uuid)', 'execute'),
  'unhide_conversation is for authenticated, not anon');

select * from finish();
rollback;
