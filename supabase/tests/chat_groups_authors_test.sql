-- Group chats, G3 follow-up (docs/plans/groups.md, D8; 20270505120000_chat_groups_authors.sql):
--   supabase test db
--
-- group_info answers former_members: the members who left or were removed, whom the caller may see and who wrote (or are named
-- in) a line of her window, so an old line keeps its author's name. Not a member who deleted her account, nor one the
-- caller has a block with (either way), nor a hidden admin, nor a banned member; and not somebody who left before a
-- since_join member's window and said nothing in it. Also: the stand-in admin and the empty-group rule when several members
-- of one group are deleted in one statement (the sweep of abandoned sign-ups).

begin;
select plan(31);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('GROUPAUTH', 'group tests', 200);

create or replace function tests.member(p_name text)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          lower(p_name) || '-' || v_id || '@example.com',
          jsonb_build_object('terms_accepted', true, 'invite_code', 'GROUPAUTH', 'name', p_name),
          now(), now(), now());
  update public.profiles
     set birth_date = '1985-06-15', city = 'Leipzig', lat = 51.3397, lng = 12.3731, genres = array['lyrik'], completed_at = now()
   where id = v_id;
  insert into public.books (profile_id, kind, position, title) values (v_id, 'top', 1, 'Emma');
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

grant usage on schema tests to authenticated;
grant execute on all functions in schema tests to authenticated;

create or replace function tests.say(p_who uuid, p_group uuid, p_text text)
returns void language plpgsql as $$
begin
  perform tests.act_as(p_who);
  perform public.send_message(p_group, p_text, gen_random_uuid());
  reset role;
end;
$$;

-- The former members the caller is told, by first name.
create or replace function tests.former(p_group uuid)
returns text language sql as $$
  select coalesce(string_agg(split_part(f ->> 'name', ' ', 1) || ':' || (f ->> 'left_reason'), ',' order by f ->> 'name'), '')
    from jsonb_array_elements(public.group_info(p_group) -> 'former_members') f;
$$;
grant execute on all functions in schema tests to authenticated;

select tests.member('Ida Test') as ida \gset
select tests.member('Berit Test') as berit \gset
select tests.member('Clara Test') as clara \gset
select tests.member('Dora Test') as dora \gset
select tests.member('Emma Test') as emma \gset
select tests.member('Fay Test') as fay \gset
select tests.member('Greta Test') as greta \gset
select tests.connect(:'ida', :'berit') \gset
select tests.connect(:'ida', :'clara') \gset
select tests.connect(:'ida', :'dora') \gset
select tests.connect(:'ida', :'emma') \gset
select tests.connect(:'ida', :'fay') \gset
select tests.connect(:'ida', :'greta') \gset

-- ----------------------------------------------------- left, removed, still in

select tests.act_as(:'ida');
select public.create_group('Alte Runde', array[:'berit', :'clara', :'dora', :'emma']::uuid[], gen_random_uuid()) as g \gset
reset role;
select tests.say(:'berit', :'g', 'Berit war hier');
select tests.say(:'clara', :'g', 'Clara auch');
select tests.say(:'dora', :'g', 'und Dora');
select tests.say(:'emma', :'g', 'Emma schweigt nie');
select tests.act_as(:'berit');
select public.leave_group(:'g');
reset role;
select tests.act_as(:'ida');
select public.remove_group_member(:'g', :'clara');
reset role;

select tests.act_as(:'ida');
select is(public.group_info(:'g') -> 'former_members' -> 0 ? 'id', true, 'former_members is a list of members with an id');
select is(tests.former(:'g'), 'Berit:left,Clara:removed', 'who left and who was removed are told with their names and why');
select is(jsonb_array_length(public.group_info(:'g') -> 'members'), 3, 'the active members are as before (Ida, Dora, Emma)');
select is((select f ->> 'name' from jsonb_array_elements(public.group_info(:'g') -> 'former_members') f where f ->> 'id' = :'berit'),
  'Berit Test', 'with her full name (the client takes the first)');
reset role;
select tests.act_as(:'dora');
select is(tests.former(:'g'), 'Berit:left,Clara:removed', 'every active member is told the same');
reset role;

-- ----------------------------------------------------------- a former member who said nothing in the window

select tests.act_as(:'ida');
select public.create_group('Stille Runde', array[:'berit', :'fay', :'greta']::uuid[], gen_random_uuid()) as gs \gset
reset role;
select tests.act_as(:'fay');
select public.leave_group(:'gs');
reset role;
select tests.act_as(:'ida');
select is(tests.former(:'gs'), 'Fay:left', 'a member who left is told when her leaving is a line in the window (named in group_left)');
reset role;

-- A since_join member does not learn of people who left before she came in and wrote nothing she can read.
select tests.act_as(:'ida');
select public.add_group_members(:'gs', array[:'emma']::uuid[]);
reset role;
update public.chat_group_members set joined_at = now() + interval '1 hour', last_read_at = now() + interval '1 hour'
 where conversation_id = :'gs' and member_id = :'emma';
select tests.act_as(:'emma');
select is(tests.former(:'gs'), '', 'a member who joins later reads from her joining: Fay left before, so her name is not told');
reset role;

-- The call's group (history all) shows the whole window.
update public.chat_groups set history = 'all' where conversation_id = :'gs';
select tests.act_as(:'emma');
select is(tests.former(:'gs'), 'Fay:left', 'history all: the whole conversation is her window');
reset role;

-- ------------------------------------------------------------------------ blocks, either way

select tests.act_as(:'ida');
select public.block_member(:'berit');
reset role;
select tests.act_as(:'ida');
select is(tests.former(:'g'), 'Clara:removed', 'a former member Ida has blocked is left out');
reset role;
select tests.act_as(:'dora');
select is(tests.former(:'g'), 'Berit:left,Clara:removed', 'for another member she is still told');
reset role;
select tests.act_as(:'ida');
select public.unblock_member(:'berit');
reset role;
select tests.act_as(:'clara');
select public.block_member(:'dora');
reset role;
select tests.act_as(:'dora');
select is(tests.former(:'g'), 'Berit:left', 'a former member who blocked her (the other way) is left out too');
reset role;
select tests.act_as(:'clara');
select public.unblock_member(:'dora');
reset role;

-- ----------------------------------------------------------------- hidden admin, banned member

select set_config('request.jwt.claims', '', true);
update public.accounts set role = 'admin' where id = :'berit';
update public.accounts set hidden = true where id = :'berit';
select tests.act_as(:'ida');
select is(tests.former(:'g'), 'Clara:removed', 'a former member who has hidden herself (an admin) is left out');
reset role;
update public.accounts set hidden = false where id = :'berit';

update public.accounts set banned_at = now() where id = :'clara';
select tests.act_as(:'ida');
select is(tests.former(:'g'), 'Berit:left', 'a banned former member is left out (everything of hers disappears)');
reset role;
update public.accounts set banned_at = null where id = :'clara';
select tests.act_as(:'ida');
select is(tests.former(:'g'), 'Berit:left,Clara:removed', 'unbanned: she is told again');
reset role;

-- --------------------------------------------------------------------- a deleted account

delete from public.profiles where id = :'clara';
select tests.act_as(:'ida');
select is(tests.former(:'g'), 'Berit:left', 'a former member who deleted her account has no row: the client keeps „Gelöschtes Mitglied“');
reset role;
select is((select count(*)::int from public.messages where conversation_id = :'g' and body = 'Clara auch' and sender_id is null), 1,
  'her line is still there, anonymised');

-- ---------------------------------------------------------- the grants and the callers

select is(has_function_privilege('anon', 'public.group_info(uuid)', 'execute'), false, 'anon cannot call group_info');
select tests.act_as(:'fay');
select throws_ok(format($$ select public.group_info(%L) $$, :'g'), 'group_unavailable', 'a former member herself reads no group, so she is told nothing');
reset role;

-- --------------------------------- several members deleted in one statement (the sweep of abandoned sign-ups)

-- Three of four members go at once; the survivor is made admin, the group stays.
select tests.member('Hanna Test') as hanna \gset
select tests.member('Ilse Test') as ilse \gset
select tests.member('Jana Test') as jana \gset
select tests.member('Kira Test') as kira \gset
select tests.connect(:'hanna', :'ilse') \gset
select tests.connect(:'hanna', :'jana') \gset
select tests.connect(:'hanna', :'kira') \gset
select tests.act_as(:'hanna');
select public.create_group('Sammellöschung', array[:'ilse', :'jana', :'kira']::uuid[], gen_random_uuid()) as gm \gset
reset role;
-- (The rows are made in this transaction, so Postgres would re-check `added_by` when the stand-in updates one; in a real
-- database they are older and it does not. Cleared here so the test asks the stand-in's question and nothing else.)
update public.chat_group_members set added_by = null where conversation_id = :'gm';
select tests.say(:'kira', :'gm', 'Kira bleibt');
select lives_ok(format($$ delete from public.profiles where id in (%L, %L, %L) $$, :'hanna', :'ilse', :'jana'),
  'three members of one group are deleted in one statement: no foreign key error from the stand-in');
select is((select count(*)::int from public.conversations where id = :'gm'), 1, 'the group stays: Kira is in it');
select is((select role from public.chat_group_members where conversation_id = :'gm' and member_id = :'kira'), 'admin', 'and she is its admin');
select is((select count(*)::int from public.chat_group_members where conversation_id = :'gm'), 1, 'the others'' memberships went with them');

-- Everybody goes at once: the group is deleted, not left empty.
select tests.member('Lena Test') as lena \gset
select tests.member('Mira Test') as mira \gset
select tests.member('Nora Test') as nora \gset
select tests.connect(:'lena', :'mira') \gset
select tests.connect(:'lena', :'nora') \gset
select tests.act_as(:'lena');
select public.create_group('Alle weg', array[:'mira', :'nora']::uuid[], gen_random_uuid()) as ga \gset
reset role;
update public.chat_group_members set added_by = null where conversation_id = :'ga';
select lives_ok(format($$ delete from public.profiles where id in (%L, %L, %L) $$, :'lena', :'mira', :'nora'),
  'all three members of a group are deleted in one statement');
select is((select count(*)::int from public.conversations where id = :'ga'), 0, 'the group is deleted with its last member, not left empty');

-- Through auth.users, as the sweep does (the cascade reaches the profiles one by one).
select tests.member('Olga Test') as olga \gset
select tests.member('Pia Test') as pia \gset
select tests.member('Quin Test') as quin \gset
select tests.member('Rita Test') as rita \gset
select tests.connect(:'olga', :'pia') \gset
select tests.connect(:'olga', :'quin') \gset
select tests.connect(:'olga', :'rita') \gset
select tests.act_as(:'olga');
select public.create_group('Sweep', array[:'pia', :'quin', :'rita']::uuid[], gen_random_uuid()) as gw \gset
reset role;
update public.chat_group_members set added_by = null where conversation_id = :'gw';
select tests.say(:'pia', :'gw', 'Pia schreibt');
select lives_ok(format($$ delete from auth.users where id in (%L, %L, %L) $$, :'olga', :'pia', :'quin'),
  'the sweep deletes three of four accounts at once through auth.users');
select is((select role from public.chat_group_members where conversation_id = :'gw' and member_id = :'rita'), 'admin', 'the one left is its admin');
select lives_ok(format($$ delete from auth.users where id in (%L) $$, :'rita'), 'and the last one goes the next time');
select is((select count(*)::int from public.conversations where id = :'gw'), 0, 'the group goes with her');

-- One at a time still promotes the longest member (G2's rule is unchanged).
select tests.member('Sara Test') as sara \gset
select tests.member('Tina Test') as tina \gset
select tests.member('Uta Test') as uta \gset
select tests.connect(:'sara', :'tina') \gset
select tests.connect(:'sara', :'uta') \gset
select tests.act_as(:'sara');
select public.create_group('Einzeln', array[:'tina', :'uta']::uuid[], gen_random_uuid()) as gz \gset
reset role;
update public.chat_group_members set added_by = null where conversation_id = :'gz';
delete from public.profiles where id = :'sara';
select is((select string_agg(role, ',' order by member_id) from public.chat_group_members where conversation_id = :'gz' and role = 'admin'), 'admin',
  'one admin deleted alone: one of the others is promoted (as before)');

-- The sweep of abandoned sign-ups: many groups of four, every member deleted by one statement on auth.users. The order the rows
-- come in decides which member's profile is already gone when another one's trigger looks for a stand-in, so a dozen groups
-- meet it (without the profile check the first run died on chat_group_members_member_id_fkey).
create temp table sweep_users (id uuid);
do $$
declare v_id uuid; i int; j int; g uuid; ids uuid[];
begin
  for i in 1..12 loop
    ids := '{}';
    for j in 1..4 loop
      v_id := gen_random_uuid();
      insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, email_confirmed_at, created_at, updated_at)
      values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'sweep-' || v_id || '@example.com',
              jsonb_build_object('terms_accepted', true, 'invite_code', 'GROUPAUTH', 'name', 'Sweep ' || i || '-' || j), now(), now(), now());
      update public.profiles set birth_date = '1985-06-15', city = 'Leipzig', lat = 51.3397, lng = 12.3731, genres = array['lyrik'],
             completed_at = now() where id = v_id;
      insert into public.books (profile_id, kind, position, title) values (v_id, 'top', 1, 'Emma');
      ids := ids || v_id;
      insert into sweep_users values (v_id);
    end loop;
    insert into public.conversations (kind) values ('group') returning id into g;
    insert into public.chat_groups (conversation_id, title, history, created_by, client_id)
    values (g, 'Sweep ' || i, 'since_join', ids[1], gen_random_uuid());
    for j in 1..4 loop
      insert into public.chat_group_members (conversation_id, member_id, role, joined_at)
      values (g, ids[j], case when j = 1 then 'admin' else 'member' end, now() + (j || ' seconds')::interval);
    end loop;
  end loop;
end $$;
select lives_ok($$ delete from auth.users where id in (select id from sweep_users) $$, 'twelve groups of four, all their members deleted by one statement');
select is((select count(*)::int from public.chat_groups where title like 'Sweep %'), 0, 'no group is left empty behind');

select * from finish();
rollback;
