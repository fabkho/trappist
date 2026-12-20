-- Chat list state, part 1 (docs/plans/chat-list-and-communities.md, L3/L4, M-B):
--   supabase test db
--
-- conversation_states is a member's own pin (1:1 and group/community) and her own hide (1:1 only): no direct table
-- grant, RLS on, FKs cascade, no row with both times null, the FK index on conversation_id. The three RPCs gate on
-- the caller (anonymous, hidden caller), the conversation kind (active group member, or conversation_party for a
-- 1:1, departed read-only chats included), keep the other state column, delete the row when both are null, are
-- idempotent, never touch message receipts, and announce conversation.state to the caller's own topic only.

begin;
select plan(136);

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

-- ------------------------------------------------------------- inbox() and inbox_summary(): D3

-- The row of a conversation in the caller's inbox, one field of it.
create or replace function tests.inbox_field(p_conv uuid, p_field text)
returns text language sql as $$
  select e ->> p_field
    from jsonb_array_elements(public.inbox() -> 'conversations') e
   where e ->> 'conversation_id' = p_conv::text;
$$;
create or replace function tests.inbox_rows()
returns integer language sql as $$
  select count(*)::int from jsonb_array_elements(public.inbox() -> 'conversations');
$$;
grant execute on function tests.inbox_field(uuid, text) to authenticated;
grant execute on function tests.inbox_rows() to authenticated;

-- Ana's direct chat with Bea has one unread (m1) and no state row; the group g is in her list too.
select tests.act_as(:'ana');
select is(tests.inbox_field(:'d', 'unread'), '1', 'D3 baseline: the direct chat shows its one unread');
select is(tests.inbox_field(:'d', 'hidden'), 'false', 'D3 baseline: the direct chat is not hidden');
reset role;

select tests.act_as(:'ana');
select public.hide_conversation(:'d');
reset role;
update public.conversation_states set hidden_at = clock_timestamp()
 where member_id = :'ana' and conversation_id = :'d';

select tests.act_as(:'ana');
select is(tests.inbox_field(:'d', 'hidden'), 'true', 'a hidden 1:1 is still in inbox() with hidden true');
select is(tests.inbox_field(:'d', 'unread'), '0', 'a hidden 1:1 shows unread 0');
select is((select count(*)::int from jsonb_array_elements(public.inbox() -> 'conversations') e
            where e ->> 'conversation_id' = :'d'::text), 1, 'the hidden 1:1 row is still returned once');
select is((public.inbox() ->> 'unread_total')::int, 0, 'the hidden 1:1 adds nothing to inbox().unread_total');
select is((select unread_total from public.inbox_summary()), 0, 'nor to inbox_summary().unread_total');
select is((select unread_conversations from public.inbox_summary()), 0, 'nor to inbox_summary().unread_conversations');
select is(tests.inbox_field(:'d', 'pinned'), 'false', 'an unpinned hidden 1:1 is not pinned');
reset role;

-- Group pin: hidden is false for a group even with a state row, pinned is true.
select tests.act_as(:'ana');
select public.set_conversation_pin(:'g', true);
reset role;

select tests.act_as(:'ana');
select is(tests.inbox_field(:'g', 'hidden'), 'false', 'a pinned group row is never hidden');
select is(tests.inbox_field(:'g', 'pinned'), 'true', 'a pinned group row is pinned');
select is(tests.inbox_field(:'d', 'pinned'), 'false', 'the unpinned direct row is not pinned');
select is(tests.inbox_rows(), 2, 'inbox() still returns all rows (the hidden 1:1 and the group)');
reset role;

-- Pinning a hidden direct chat keeps hidden; unpinning it keeps hidden too.
select tests.act_as(:'ana');
select public.set_conversation_pin(:'d', true);
reset role;
select tests.act_as(:'ana');
select is(tests.inbox_field(:'d', 'hidden'), 'true', 'pinning a hidden direct chat keeps hidden true');
select is(tests.inbox_field(:'d', 'pinned'), 'true', 'and sets pinned true');
reset role;
select is((select row(pinned_at is not null, hidden_at is not null)::text
              from public.conversation_states where member_id = :'ana' and conversation_id = :'d'),
  '(t,t)', 'the state row holds both pin and hide');

select tests.act_as(:'ana');
select public.set_conversation_pin(:'d', false);
reset role;
select tests.act_as(:'ana');
select is(tests.inbox_field(:'d', 'hidden'), 'true', 'unpinning a hidden direct chat leaves hidden true');
select is(tests.inbox_field(:'d', 'pinned'), 'false', 'and clears pinned');
reset role;
select is((select row(pinned_at is not null, hidden_at is not null)::text
              from public.conversation_states where member_id = :'ana' and conversation_id = :'d'),
  '(f,t)', 'the state row keeps hidden_at only');

-- Unhiding clears hidden; a pin survives and the old unread count returns.
select tests.act_as(:'ana');
select public.set_conversation_pin(:'d', true);
select public.unhide_conversation(:'d');
reset role;
select tests.act_as(:'ana');
select is(tests.inbox_field(:'d', 'hidden'), 'false', 'unhiding clears hidden');
select is(tests.inbox_field(:'d', 'pinned'), 'true', 'unhiding keeps the pin');
select is(tests.inbox_field(:'d', 'unread'), '1', 'the old unread count returns on unhide');
select is((public.inbox() ->> 'unread_total')::int, 1, 'the visible direct chat joins inbox().unread_total');
select is((select unread_total from public.inbox_summary()), 1, 'and inbox_summary().unread_total');
select is((select unread_conversations from public.inbox_summary()), 1, 'and its unread_conversations');
reset role;
select is((select row(pinned_at is not null, hidden_at is not null)::text
              from public.conversation_states where member_id = :'ana' and conversation_id = :'d'),
  '(t,f)', 'the state row keeps pinned_at only');

-- Hide, then a new message from the other member: visible again with old + new unread.
select tests.act_as(:'ana');
select public.hide_conversation(:'d');
reset role;
update public.conversation_states set hidden_at = clock_timestamp()
 where member_id = :'ana' and conversation_id = :'d';
select tests.act_as(:'ana');
select is(tests.inbox_field(:'d', 'hidden'), 'true', 'hiding again hides the pinned direct chat');
select is(tests.inbox_field(:'d', 'unread'), '0', 'and suppresses its unread');
reset role;
select tests.act_as(:'bea');
select (public.send_message(:'d', 'Zweite', gen_random_uuid())).id as m2 \gset
reset role;
select tests.act_as(:'ana');
select is(tests.inbox_field(:'d', 'hidden'), 'false', 'a newer message makes the hidden 1:1 visible again');
select is(tests.inbox_field(:'d', 'unread'), '2', 'with the old and the new unread counted (receipts were untouched)');
select is(tests.inbox_field(:'d', 'pinned'), 'true', 'the pin survives the hide and the return');
select is((public.inbox() ->> 'unread_total')::int, 2, 'the returned row counts in inbox().unread_total');
select is((select unread_total from public.inbox_summary()), 2, 'and in inbox_summary().unread_total');
select is((select unread_conversations from public.inbox_summary()), 1, 'in one unread conversation');
reset role;

-- Live-like sequence: hide, message, read. mark_read clears both receipts normally.
select tests.act_as(:'ana');
select public.mark_read(:'d') as cleared \gset
reset role;
select is(:'cleared'::int, 2, 'mark_read clears the old and the new unread after the return');
select tests.act_as(:'ana');
select is(tests.inbox_field(:'d', 'unread'), '0', 'the row is at 0 after mark_read');
select is(tests.inbox_field(:'d', 'hidden'), 'false', 'and still visible');
select is((public.inbox() ->> 'unread_total')::int, 0, 'inbox().unread_total is 0');
select is((select unread_total from public.inbox_summary()), 0, 'inbox_summary().unread_total is 0');
select is((select unread_conversations from public.inbox_summary()), 0, 'inbox_summary().unread_conversations is 0');
reset role;

-- Muted group + hidden 1:1 interplay.
select tests.act_as(:'ana');
select public.create_group('Mute', array[:'bea', :'cleo']::uuid[], gen_random_uuid()) as gm \gset
reset role;
select tests.act_as(:'bea');
select public.send_message(:'gm', 'Gruß', gen_random_uuid());
reset role;
select tests.act_as(:'ana');
select is(tests.inbox_field(:'gm', 'unread'), '1', 'the new group shows its one unread');
select is(tests.inbox_field(:'gm', 'muted'), 'false', 'and is not muted yet');
select is(tests.inbox_field(:'gm', 'hidden'), 'false', 'and is never hidden');
reset role;

-- Bea sends a third direct message; Ana hides d again, so the hidden row has unread suppressed.
select tests.act_as(:'bea');
select public.send_message(:'d', 'Dritte', gen_random_uuid());
reset role;
select tests.act_as(:'ana');
select public.hide_conversation(:'d');
reset role;
update public.conversation_states set hidden_at = clock_timestamp()
 where member_id = :'ana' and conversation_id = :'d';
select tests.act_as(:'ana');
select is(tests.inbox_field(:'d', 'hidden'), 'true', 'the direct chat is hidden again with a new unread');
select is((public.inbox() ->> 'unread_total')::int, 1, 'the unmuted group counts; the unmuted hidden direct row does not');
select is((select unread_total from public.inbox_summary()), 1, 'inbox_summary() excludes the hidden direct row too');
select is((select unread_conversations from public.inbox_summary()), 1, 'and counts only the group conversation');
reset role;

update public.chat_group_members set muted_until = 'infinity'
 where conversation_id = :'gm' and member_id = :'ana';
select tests.act_as(:'ana');
select is(tests.inbox_field(:'gm', 'muted'), 'true', 'the group is muted');
select is(tests.inbox_field(:'gm', 'unread'), '1', 'a muted group still shows its unread in the row');
select is((public.inbox() ->> 'unread_total')::int, 0, 'a muted group and a hidden direct row are counted nowhere in inbox()');
select is((select unread_total from public.inbox_summary()), 0, 'nor in inbox_summary().unread_total');
select is((select unread_conversations from public.inbox_summary()), 0, 'nor in its unread_conversations');
reset role;

-- Unhiding while the group stays muted: only the direct chat's unread counts.
select tests.act_as(:'ana');
select public.unhide_conversation(:'d');
reset role;
select tests.act_as(:'ana');
select is(tests.inbox_field(:'d', 'hidden'), 'false', 'unhiding makes the direct row visible');
select is(tests.inbox_field(:'d', 'unread'), '1', 'with its new unread');
select is((public.inbox() ->> 'unread_total')::int, 1, 'only the visible direct chat counts; the muted group stays out');
select is((select unread_total from public.inbox_summary()), 1, 'inbox_summary().unread_total too');
select is((select unread_conversations from public.inbox_summary()), 1, 'and one unread conversation');
reset role;

update public.chat_group_members set muted_until = null
 where conversation_id = :'gm' and member_id = :'ana';
select tests.act_as(:'ana');
select is((public.inbox() ->> 'unread_total')::int, 2, 'unmuting the group adds its unread back');
select is((select unread_total from public.inbox_summary()), 2, 'inbox_summary().unread_total counts both');
select is((select unread_conversations from public.inbox_summary()), 2, 'and both conversations');
reset role;

-- A group row is never hidden even if a state row carries hidden_at.
insert into public.conversation_states (member_id, conversation_id, hidden_at)
values (:'ana', :'gm', now());
select tests.act_as(:'ana');
select is(tests.inbox_field(:'gm', 'hidden'), 'false', 'a group row stays hidden false with a hidden_at state row');
select is(tests.inbox_field(:'gm', 'unread'), '1', 'and keeps its normal unread');
select is((public.inbox() ->> 'unread_total')::int, 2, 'and still counts in inbox().unread_total');
reset role;

-- Hide predicate boundary on Cleo's direct chat with Dora: a message at hidden_at is hidden, a newer one visible.
insert into public.messages (conversation_id, sender_id, kind, body, client_id, created_at)
values (:'cd', :'dora', 'text', 'Grenze', gen_random_uuid(), timestamptz '2026-06-01 12:00:00+00');
update public.conversations set last_message_at = timestamptz '2026-06-01 12:00:00+00' where id = :'cd';
insert into public.conversation_states (member_id, conversation_id, hidden_at)
values (:'cleo', :'cd', timestamptz '2026-06-01 12:00:00+00');
select tests.act_as(:'cleo');
select is(tests.inbox_field(:'cd', 'hidden'), 'true', 'a message at hidden_at is still hidden');
select is(tests.inbox_field(:'cd', 'unread'), '0', 'and its unread is suppressed');
reset role;

insert into public.messages (conversation_id, sender_id, kind, body, client_id, created_at)
values (:'cd', :'dora', 'text', 'Danach', gen_random_uuid(), timestamptz '2026-06-01 12:00:01+00');
update public.conversations set last_message_at = timestamptz '2026-06-01 12:00:01+00' where id = :'cd';
select tests.act_as(:'cleo');
select is(tests.inbox_field(:'cd', 'hidden'), 'false', 'a message one second newer makes it visible');
select is(tests.inbox_field(:'cd', 'unread'), '2', 'and both messages count as unread');
reset role;

-- A departed read-only direct chat (Eva and Fay) follows the same predicate; pin survives hide and unhide.
select tests.act_as(:'eva');
select is(tests.inbox_field(:'df', 'hidden'), 'true', 'the departed direct chat is hidden from its existing state');
select is(tests.inbox_field(:'df', 'pinned'), 'true', 'and pinned');
select is(tests.inbox_field(:'df', 'unread'), '0', 'with unread 0');
select public.unhide_conversation(:'df');
select is(tests.inbox_field(:'df', 'hidden'), 'false', 'unhiding the departed direct chat clears hidden');
select is(tests.inbox_field(:'df', 'pinned'), 'true', 'and keeps its pin');
select public.hide_conversation(:'df');
select is(tests.inbox_field(:'df', 'hidden'), 'true', 'hiding the departed direct chat hides it again');
select is(tests.inbox_field(:'df', 'pinned'), 'true', 'and keeps its pin');
reset role;

-- A left or removed group member is not in the inbox even with a state row.
insert into public.conversation_states (member_id, conversation_id, pinned_at)
values (:'bea', :'g', now());
insert into public.conversation_states (member_id, conversation_id, pinned_at)
values (:'cleo', :'g', now());
select tests.act_as(:'bea');
select is((select count(*)::int from jsonb_array_elements(public.inbox() -> 'conversations') e
            where e ->> 'conversation_id' = :'g'::text), 0,
  'a member who left is not in the inbox even with a state row');
reset role;
select tests.act_as(:'cleo');
select is((select count(*)::int from jsonb_array_elements(public.inbox() -> 'conversations') e
            where e ->> 'conversation_id' = :'g'::text), 0,
  'a removed member is not resurrected in the inbox by a state row');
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
