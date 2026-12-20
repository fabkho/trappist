-- Communities, part 1 (docs/plans/chat-list-and-communities.md, C1/C2/C3/C5; M-C D4):
--   supabase test db
--
-- A community is a public group chat: chat_groups.visibility 'public', history all, no call/book, a description
-- (1..200); notify off by default on every entry path; cap 200 (private stays 30) through group_cap; 3 creations
-- a day (Orga admin unlimited), 30 joins a day; create_community (idempotent, client-id conflict with a private
-- group refused), join_community (idempotent active, reactivates a left row, refuses a removed one, pairwise
-- blocks do not gate it), set_group_notify (own active row only); leave_group unchanged (handover, last leave
-- deletes); the system lines reuse group_created/group_joined/group_added/group_left.
--
-- Part 2 (D5): communities()/community_public() discovery and preview, public photo sign, group_info visibility/
-- description/notify, push notify gate on group_message only, no buddy reads in a community, admin stats keys,
-- inbox() group visibility.

begin;
select plan(246);

create schema if not exists tests;

insert into public.invite_codes (code, label, max_uses) values ('COMMUNITIES', 'community tests', 500);

create or replace function tests.member(p_name text, p_complete boolean default true)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          lower(p_name) || '-' || v_id || '@example.com',
          jsonb_build_object('terms_accepted', true, 'invite_code', 'COMMUNITIES', 'name', p_name),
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

create or replace function tests.act_as(p_id uuid)
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
  set local role authenticated;
end;
$$;

create or replace function tests.lines(p_conv uuid)
returns text language sql as $$
  select coalesce(string_agg(m.body || coalesce(':' || a.name, '') || coalesce('>' || s.name, ''), ' ' order by m.created_at, m.id), '')
    from public.messages m
    left join public.profiles a on a.id = m.actor_id
    left join public.profiles s on s.id = m.subject_id
   where m.conversation_id = p_conv and m.kind = 'system';
$$;

create or replace function tests.roles(p_conv uuid)
returns text language sql as $$
  select string_agg(p.name || '=' || m.role, ' ' order by m.role, p.name)
    from public.chat_group_members m join public.profiles p on p.id = m.member_id
   where m.conversation_id = p_conv and m.left_at is null;
$$;

create or replace function tests.events(p_member uuid, p_event text, p_conv uuid)
returns integer language sql as $$
  select count(*)::int from realtime.messages
   where topic = public.member_topic(p_member) and event = p_event
     and payload ->> 'conversation_id' = p_conv::text;
$$;

create or replace function tests.holds_lock(p_key text)
returns boolean language sql as $$
  select exists (select 1 from pg_locks
                  where locktype = 'advisory' and pid = pg_backend_pid() and objsubid = 1
                    and ((classid::bigint << 32) | objid::bigint) = hashtextextended(p_key, 0));
$$;

create or replace function tests.fillers(p_n integer)
returns void language plpgsql as $$
declare v_id uuid;
begin
  for i in 1..p_n loop
    v_id := tests.member('Z' || lpad(i::text, 3, '0'));
  end loop;
end;
$$;

grant usage on schema tests to authenticated;
grant execute on all functions in schema tests to authenticated;

-- ------------------------------------------------------------------ fixtures

select tests.member('Ada')   as ada \gset
select tests.member('Ben')   as ben \gset
select tests.member('Cleo')  as cleo \gset
select tests.member('Dora')  as dora \gset
select tests.member('Eva')   as eva \gset
select tests.member('Fay')   as fay \gset
select tests.member('Gus')   as gus \gset
select tests.member('Hal', false) as hal \gset
select tests.member('Ivy')   as ivy \gset
select tests.member('Jon')   as jon \gset
select tests.member('Kim')   as kim \gset
select tests.member('Mia')   as mia \gset
select tests.member('Nia')   as nia \gset
select tests.member('Ola')   as ola \gset
select tests.member('Quinn') as quinn \gset
select tests.member('Rita')  as rita \gset
select tests.member('Sara')  as sara \gset

-- Gus is a hidden admin; Ivy is banned; Hal's profile is not finished; Kim is the Orga admin (not hidden);
-- Ada blocks Jon (a pairwise block).
update public.accounts set role = 'admin', hidden = true where id = :'gus';
update public.accounts set banned_at = now() where id = :'ivy';
update public.accounts set role = 'admin' where id = :'kim';
insert into public.blocks (blocker_id, blocked_id) values (:'ada', :'jon');

-- --------------------------------------------------- schema: columns and checks

insert into public.conversations (kind) values ('group') returning id as convx \gset
select tests.act_as(:'ada');
select public.create_post(gen_random_uuid(), 'book', 'all', null, null, null, '{"status":"buddy","title":"Titel"}') as post \gset
reset role;

select throws_ok(
  format($$ insert into public.chat_groups (conversation_id, title, history, visibility)
            values (%L, 'X', 'all', 'club') $$, :'convx'),
  '23514', null, 'visibility is private or public');
select throws_ok(
  format($$ insert into public.chat_groups (conversation_id, title, history, visibility)
            values (%L, 'X', 'all', 'public') $$, :'convx'),
  '23514', null, 'a public row needs a description');
select throws_ok(
  format($$ insert into public.chat_groups (conversation_id, title, history, visibility, description)
            values (%L, 'X', 'since_join', 'public', 'Text') $$, :'convx'),
  '23514', null, 'a public row has history all');
select throws_ok(
  format($$ insert into public.chat_groups (conversation_id, title, history, visibility, description, book)
            values (%L, 'X', 'all', 'public', 'Text', '{"title":"Buch"}'::jsonb) $$, :'convx'),
  '23514', null, 'a public row has no book');
select throws_ok(
  format($$ insert into public.chat_groups (conversation_id, title, history, visibility, description, source_post_id)
            values (%L, 'X', 'all', 'public', 'Text', %L) $$, :'convx', :'post'),
  '23514', null, 'a public row has no call');
select throws_ok(
  format($$ insert into public.chat_groups (conversation_id, title, history, description)
            values (%L, 'X', 'all', %L) $$, :'convx', repeat('d', 201)),
  '23514', null, 'a description has at most 200 characters');
select throws_ok(
  format($$ insert into public.chat_groups (conversation_id, title, history, description)
            values (%L, 'X', 'all', '') $$, :'convx'),
  '23514', null, 'a description is not empty');
select lives_ok(
  format($$ insert into public.chat_groups (conversation_id, title, history, visibility, description)
            values (%L, 'X', 'all', 'public', 'Text') $$, :'convx'),
  'a valid public row passes every check');
delete from public.conversations where id = :'convx';

-- -------------------------------------------------------- create_community: 0 others

select tests.act_as(:'ada');
select gen_random_uuid() as k0 \gset
select public.create_community('Erste Community', 'Beschreibung', null, :'k0') as c0 \gset
reset role;

select is((select kind from public.conversations where id = :'c0'), 'group', 'a community is a group conversation');
select is((select row(visibility, history, description, source_post_id, book)::text
             from public.chat_groups where conversation_id = :'c0'),
  row('public', 'all', 'Beschreibung', null::uuid, null::jsonb)::text,
  'public, history all, description set, no call, no book');
select is((select created_by from public.chat_groups where conversation_id = :'c0'), :'ada'::uuid, 'made by her');
select is(tests.roles(:'c0'), 'Ada=admin', 'she is the admin and alone');
select is((select count(*)::int from public.chat_group_members where conversation_id = :'c0' and left_at is null), 1,
  'one active member with no others');
select is((select notify from public.chat_group_members where conversation_id = :'c0' and member_id = :'ada'), true,
  'the creator notifies by default');
select is((select last_read_at is not null and last_read_at = joined_at from public.chat_group_members
            where conversation_id = :'c0' and member_id = :'ada'), true,
  'her cursor starts at her joining');
select is(tests.lines(:'c0'), 'group_created:Ada', 'one existing group_created line');
select is((select count(*)::int from public.messages where conversation_id = :'c0'), 1, 'and it is the only message');
select is((select count(*)::int from public.chat_group_rate_log where actor_id = :'ada' and kind = 'community'), 1,
  'one community in the daily log');
select is((select coalesce(sum(n), 0)::int from public.chat_group_rate_log where actor_id = :'ada' and kind = 'add'), 0,
  'no add charge for a community without members');
select is(tests.events(:'ada', 'group.changed', :'c0'), 1, 'group_changed is emitted to the creator');

-- ------------------------------------------------ create_community: n others, notify off, no add charge

select tests.act_as(:'ada');
select gen_random_uuid() as k1 \gset
select public.create_community('Mitglieder', 'Mit Menschen',
  array[:'ben', :'ben', :'cleo', :'ada']::uuid[], :'k1') as c1 \gset
reset role;

select is(tests.roles(:'c1'), 'Ada=admin Ben=member Cleo=member',
  'a duplicate and herself in the list add nobody twice');
select is((select count(*)::int from public.chat_group_members where conversation_id = :'c1' and left_at is null), 3,
  'three active members');
select is((select notify from public.chat_group_members where conversation_id = :'c1' and member_id = :'ben'), false,
  'an initial member starts with notify off');
select is((select notify from public.chat_group_members where conversation_id = :'c1' and member_id = :'cleo'), false,
  'and so does the next one');
select is((select added_by from public.chat_group_members where conversation_id = :'c1' and member_id = :'ben'), :'ada'::uuid,
  'the creator added them');
select is((select last_read_at is not null and last_read_at = joined_at from public.chat_group_members
            where conversation_id = :'c1' and member_id = :'ben'), true,
  'their cursors start at their joining');
select is(tests.lines(:'c1'), 'group_created:Ada', 'one group_created line, no add lines');
select is((select count(*)::int from public.messages where conversation_id = :'c1'), 1, 'only that line');
select is(tests.events(:'ben', 'group.changed', :'c1') + tests.events(:'cleo', 'group.changed', :'c1'), 2,
  'group_changed is emitted to both initial members');
select is((select coalesce(sum(n), 0)::int from public.chat_group_rate_log where actor_id = :'ada' and kind = 'add'), 0,
  'the initial members are no add-rate charge');
select is((select count(*)::int from public.chat_group_rate_log where actor_id = :'ada' and kind = 'community'), 2,
  'two communities in the daily log');

-- Idempotent retry returns the same community, with no line, no member and no rate charge.
select tests.act_as(:'ada');
select is(public.create_community('Anders', 'Anders', array[:'fay']::uuid[], :'k1'), :'c1'::uuid,
  'the same client id again returns the same community');
reset role;
select is((select count(*)::int from public.messages where conversation_id = :'c1'), 1, 'no second system line');
select is((select count(*)::int from public.chat_group_members where conversation_id = :'c1' and member_id = :'fay'), 0,
  'no member from the retry');
select is((select count(*)::int from public.chat_group_rate_log where actor_id = :'ada' and kind = 'community'), 2,
  'no second rate charge');

-- ------------------------------------------------------------ create_community: refusals

select tests.act_as(null);
select throws_ok($$ select public.create_community('Anon', 'Text', null, gen_random_uuid()) $$,
  'not_signed_in', 'nobody signed in creates no community');
reset role;

select tests.act_as(:'ada');
select throws_ok($$ select public.create_community('Ohne Id', 'Text', null, null) $$,
  'group_client_id_required', 'a client id is required');
select throws_ok(format($$ select public.create_community(%L, 'Text', null, gen_random_uuid()) $$, '   '),
  'group_title_invalid', 'a title is required');
select throws_ok(format($$ select public.create_community(%L, 'Text', null, gen_random_uuid()) $$, repeat('x', 61)),
  'group_title_invalid', 'a title has at most 60 characters');
select throws_ok(format($$ select public.create_community('Titel', %L, null, gen_random_uuid()) $$, null),
  'group_description_invalid', 'a description is required');
select throws_ok(format($$ select public.create_community('Titel', %L, null, gen_random_uuid()) $$, '   '),
  'group_description_invalid', 'a blank description is no description');
select throws_ok(format($$ select public.create_community('Titel', %L, null, gen_random_uuid()) $$, repeat('d', 201)),
  'group_description_invalid', 'a description has at most 200 characters');
select throws_ok(format($$ select public.create_community('Titel', 'Text', array[%L]::uuid[], gen_random_uuid()) $$, :'gus'),
  'group_not_connected', 'a hidden member cannot be an initial member');
select throws_ok(format($$ select public.create_community('Titel', 'Text', array[%L]::uuid[], gen_random_uuid()) $$, :'ivy'),
  'group_not_connected', 'a banned member neither');
select throws_ok(format($$ select public.create_community('Titel', 'Text', array[%L]::uuid[], gen_random_uuid()) $$, :'hal'),
  'group_not_connected', 'an unfinished profile neither');
select throws_ok(format($$ select public.create_community('Titel', 'Text', array[%L]::uuid[], gen_random_uuid()) $$, :'jon'),
  'group_not_connected', 'a blocked member neither');
select throws_ok(
  format($$ select public.create_community('Titel', 'Text', (select array_agg(gen_random_uuid()) from generate_series(1, 200)), gen_random_uuid()) $$),
  'group_too_many', '200 others are too many (creator + 199 = 200)');
reset role;

select tests.act_as(:'gus');
select public.create_community('Verborgen', 'Text', array[:'ben']::uuid[], gen_random_uuid()) as gus_c \gset
reset role;
select is(tests.roles(:'gus_c'), 'Gus=admin Ben=member',
  'a hidden Orga admin creates a community with a visible initial member');
select tests.act_as(:'hal');
select throws_ok($$ select public.create_community('Unfertig', 'Text', null, gen_random_uuid()) $$,
  'group_not_allowed', 'an unfinished profile creates no community');
reset role;
select tests.act_as(:'ivy');
select throws_ok($$ select public.create_community('Gesperrt', 'Text', null, gen_random_uuid()) $$,
  'group_not_allowed', 'a banned member creates no community');
reset role;

-- Boundaries accepted: 60-char title, 200-char description; self in the list is filtered out (only creator).
select tests.act_as(:'cleo');
select public.create_community(repeat('x', 60), repeat('d', 200), array[:'cleo']::uuid[], gen_random_uuid()) as cself \gset
reset role;
select is(char_length((select title from public.chat_groups where conversation_id = :'cself')), 60,
  '60 characters in the title are fine');
select is(char_length((select description from public.chat_groups where conversation_id = :'cself')), 200,
  '200 characters in the description are fine');
select is(tests.roles(:'cself'), 'Cleo=admin', 'herself in the member list is filtered out, never added as an other');
select is((select count(*)::int from public.chat_group_members where conversation_id = :'cself'), 1,
  'and no second row exists for her');

-- -------------------------------------------------- client-id collision with a private group

select tests.act_as(:'dora');
select gen_random_uuid() as kp \gset
select public.create_group('Privat', array[:'ben', :'cleo']::uuid[], :'kp') as gp \gset
select throws_ok(format($$ select public.create_community('Kollision', 'Text', null, %L) $$, :'kp'),
  'group_client_id_conflict', 'a private group''s client id is refused for a community');
reset role;
select is((select row(visibility, description)::text from public.chat_groups where conversation_id = :'gp'),
  row('private', null::text)::text, 'the private group is still private and untouched');
select is((select count(*)::int from public.chat_groups where created_by = :'dora'), 1,
  'no community was created and the private group was not revealed (still one group)');
select is((select bool_and(notify) from public.chat_group_members where conversation_id = :'gp'), true,
  'old-style private group member rows default notify to true');

-- ---------------------------------------------------- create_community: 3 per rolling 24 h

select tests.act_as(:'ben');
select gen_random_uuid() as kb1 \gset
select public.create_community('Ben 1', 'Text', null, :'kb1') as b1 \gset
select public.create_community('Ben 2', 'Text', null, gen_random_uuid());
select public.create_community('Ben 3', 'Text', null, gen_random_uuid());
select throws_ok($$ select public.create_community('Ben 4', 'Text', null, gen_random_uuid()) $$,
  'group_rate_limited', 'the fourth community in a day is refused');
select is(public.create_community('Ben 1', 'Text', null, :'kb1'), :'b1'::uuid,
  'a retry of the first still returns it at the limit');
reset role;
select is((select count(*)::int from public.chat_groups where created_by = :'ben' and visibility = 'public'), 3,
  'three communities were made');
select is((select count(*)::int from public.chat_group_rate_log where actor_id = :'ben' and kind = 'community'), 3,
  'and logged; the retry charged nothing');
delete from public.conversations where id = :'b1';
select tests.act_as(:'ben');
select throws_ok($$ select public.create_community('Ben neu', 'Text', null, gen_random_uuid()) $$,
  'group_rate_limited', 'deleting a community does not give the day back');
reset role;

-- ------------------------------------------------- create_community: Orga admin unlimited

select tests.act_as(:'kim');
select count(public.create_community('Kim ' || n, 'Text', null, gen_random_uuid())) as kn
  from generate_series(1, 4) n \gset
reset role;
select is(:'kn'::int, 4, 'the Orga admin creates four in a day');
select is((select count(*)::int from public.chat_groups where created_by = :'kim' and visibility = 'public'), 4,
  'four communities exist');
select is((select count(*)::int from public.chat_group_rate_log where actor_id = :'kim' and kind = 'community'), 4,
  'and all four are logged');

-- ---------------------------------------------------------------- join_community

select tests.act_as(:'eva');
select public.join_community(:'c0');
reset role;
select is((select count(*)::int from public.chat_group_members where conversation_id = :'c0' and left_at is null), 2,
  'a member joins an open community');
select is((select row(role, added_by is null, notify, left_at is null, last_read_at is not null)::text
             from public.chat_group_members where conversation_id = :'c0' and member_id = :'eva'),
  row('member'::text, true, false, true, true)::text,
  'the joined member is a plain member, came herself, notify off, locked in');
select is((select last_read_at = joined_at from public.chat_group_members
            where conversation_id = :'c0' and member_id = :'eva'), true,
  'her cursor starts at her joining');
select is(tests.lines(:'c0'), 'group_created:Ada group_joined>Eva', 'one group_joined line with her as subject');
select is(tests.events(:'eva', 'group.changed', :'c0'), 1, 'group_changed is emitted to her');
select is((select sum(n)::int from public.chat_group_rate_log where actor_id = :'eva' and kind = 'join'), 1,
  'the join is logged once');
select is(tests.holds_lock('chat_group:' || :'c0'), true,
  'joining took the group''s advisory lock (two joins cannot both pass the cap)');
select is(tests.holds_lock('chat_group:' || :'c1'), false, 'and only that community''s lock');
select is(tests.events(:'ada', 'group.changed', :'c0'), 2, 'the existing member also hears group_changed');

-- Active member: idempotent no-op (no line, no rate, no broadcast).
select tests.act_as(:'eva');
select lives_ok(format($$ select public.join_community(%L) $$, :'c0'), 'joining again as an active member is a no-op');
reset role;
select is((select count(*)::int from public.messages where conversation_id = :'c0'), 2, 'no new system line on the retry');
select is((select sum(n)::int from public.chat_group_rate_log where actor_id = :'eva' and kind = 'join'), 1,
  'no new join rate charge on the retry');
select is(tests.events(:'eva', 'group.changed', :'c0'), 1, 'no new broadcast on the retry');

-- Left row: leave, then the same row is reactivated with notify off and a fresh cursor.
select joined_at as eva_first_joined from public.chat_group_members
 where conversation_id = :'c0' and member_id = :'eva' \gset
select tests.act_as(:'eva');
select lives_ok(format($$ select public.leave_group(%L) $$, :'c0'), 'a member leaves the community');
reset role;
select is((select row(left_at is not null, left_reason)::text from public.chat_group_members
            where conversation_id = :'c0' and member_id = :'eva'), row(true, 'left'::text)::text,
  'her row says she left');
select tests.act_as(:'eva');
select public.join_community(:'c0');
reset role;
select is((select count(*)::int from public.chat_group_members where conversation_id = :'c0' and member_id = :'eva'), 1,
  'she rejoins on the same row, no duplicate');
select is((select left_at is null and left_reason is null from public.chat_group_members
            where conversation_id = :'c0' and member_id = :'eva'), true, 'the left fields are cleared');
select is((select notify from public.chat_group_members where conversation_id = :'c0' and member_id = :'eva'), false,
  'the reactivated row starts with notify off again');
select is((select role = 'member' and added_by is null from public.chat_group_members
            where conversation_id = :'c0' and member_id = :'eva'), true, 'as a plain member who came herself');
select is((select joined_at = last_read_at and joined_at > :'eva_first_joined'::timestamptz
             from public.chat_group_members where conversation_id = :'c0' and member_id = :'eva'), true,
  'a new joined_at and a cursor at it');
select is((select count(*)::int from public.messages where conversation_id = :'c0' and body = 'group_joined'), 2,
  'one new group_joined line for the return');
select is((select sum(n)::int from public.chat_group_rate_log where actor_id = :'eva' and kind = 'join'), 2,
  'the second join is logged');
select is(tests.events(:'eva', 'group.changed', :'c0'), 3, 'leaving and returning broadcast each time');

-- Removed row: refused (an admin must add her back).
select tests.act_as(:'ada');
select lives_ok(format($$ select public.remove_group_member(%L, %L) $$, :'c0', :'eva'), 'an admin removes a member');
reset role;
select is((select left_reason from public.chat_group_members where conversation_id = :'c0' and member_id = :'eva'),
  'removed', 'the row says removed');
select tests.act_as(:'eva');
select throws_ok(format($$ select public.join_community(%L) $$, :'c0'), 'group_removed',
  'a removed member cannot rejoin herself');
select throws_ok(format($$ select public.set_group_notify(%L, false) $$, :'c0'), 'group_unavailable',
  'a removed member cannot set notifications either');
reset role;
select is((select sum(n)::int from public.chat_group_rate_log where actor_id = :'eva' and kind = 'join'), 2,
  'the refused rejoin is not logged');

-- The admin adds her back and directly adds a new member to the community.
select tests.act_as(:'ada');
select is(public.add_group_members(:'c0', array[:'eva']::uuid[]), 1, 'an admin adds the removed member back');
select is(public.add_group_members(:'c0', array[:'fay']::uuid[]), 1, 'an admin directly adds a new member to the community');
reset role;
select is((select left_at is null and left_reason is null and notify = false from public.chat_group_members
            where conversation_id = :'c0' and member_id = :'eva'), true,
  'a member added back to a community is active again with notify off');
select is((select row(notify, added_by)::text from public.chat_group_members
            where conversation_id = :'c0' and member_id = :'fay'), row(false, :'ada'::uuid)::text,
  'the newly added member is in with notify off, added by the admin');
select is((select count(*)::int from public.messages where conversation_id = :'c0' and body = 'group_added'), 2,
  'two group_added lines for the two admin adds');
select is((select sum(n)::int from public.chat_group_rate_log where actor_id = :'ada' and kind = 'add'), 2,
  'the direct adds count toward the admin''s add budget');

-- A pairwise block does not gate joining.
select tests.act_as(:'jon');
select lives_ok(format($$ select public.join_community(%L) $$, :'c0'), 'a member blocked by the creator may still join');
reset role;
select is((select count(*)::int from public.chat_group_members where conversation_id = :'c0' and member_id = :'jon' and left_at is null),
  1, 'she is an active member');
select is((select notify from public.chat_group_members where conversation_id = :'c0' and member_id = :'jon'), false,
  'with notify off');
select is((select count(*)::int from public.messages where conversation_id = :'c0' and body = 'group_joined'
              and subject_id = :'jon'), 1, 'one group_joined line for her');
select is(tests.events(:'jon', 'group.changed', :'c0'), 1, 'she hears group_changed');

-- Joining actor gates and refused conversations.
select tests.act_as(:'gus');
select throws_ok(format($$ select public.join_community(%L) $$, :'c0'), 'group_member_hidden', 'a hidden member cannot join');
reset role;
select tests.act_as(:'hal');
select throws_ok(format($$ select public.join_community(%L) $$, :'c0'), 'group_not_allowed', 'an unfinished profile cannot join');
reset role;
select tests.act_as(:'ivy');
select throws_ok(format($$ select public.join_community(%L) $$, :'c0'), 'group_not_allowed', 'a banned member cannot join');
reset role;
select tests.act_as(null);
select throws_ok(format($$ select public.join_community(%L) $$, :'c0'), 'not_signed_in', 'nobody signed in joins nothing');
reset role;
select is((select count(*)::int from public.chat_group_members
            where member_id in (:'gus', :'hal', :'ivy') and conversation_id = :'c0'), 0,
  'none of them got a row');
select tests.act_as(:'eva');
select throws_ok(format($$ select public.join_community(%L) $$, :'gp'), 'group_unavailable', 'a private group cannot be joined');
select throws_ok(format($$ select public.join_community(%L) $$, gen_random_uuid()), 'group_unavailable',
  'an unknown conversation cannot be joined');
reset role;

-- ---------------------------------------------------------------- set_group_notify

-- Baseline before the notification switch (Fay is active in c0, notify off).
select (select count(*)::int from public.messages where conversation_id = :'c0') as msg_before \gset
select tests.events(:'fay', 'group.changed', :'c0') as ev_before \gset
select tests.act_as(:'fay');
select lives_ok(format($$ select public.set_group_notify(%L, true) $$, :'c0'), 'a member turns notifications on');
reset role;
select is((select notify from public.chat_group_members where conversation_id = :'c0' and member_id = :'fay'), true,
  'notifications are on');
select tests.act_as(:'fay');
select lives_ok(format($$ select public.set_group_notify(%L, true) $$, :'c0'), 'setting the same value again is idempotent');
reset role;
select is((select notify from public.chat_group_members where conversation_id = :'c0' and member_id = :'fay'), true,
  'still on');
select tests.act_as(:'fay');
select lives_ok(format($$ select public.set_group_notify(%L, false) $$, :'c0'), 'a member turns notifications off');
reset role;
select is((select notify from public.chat_group_members where conversation_id = :'c0' and member_id = :'fay'), false,
  'notifications are off');
select tests.act_as(:'fay');
select lives_ok(format($$ select public.set_group_notify(%L, false) $$, :'c0'), 'setting off again is idempotent');
reset role;
select is((select notify from public.chat_group_members where conversation_id = :'c0' and member_id = :'fay'), false,
  'still off');
select tests.act_as(:'fay');
select lives_ok(format($$ select public.set_group_notify(%L, null) $$, :'c0'), 'null means on');
reset role;
select is((select notify from public.chat_group_members where conversation_id = :'c0' and member_id = :'fay'), true,
  'notifications are on again');
select is((select count(*)::int from public.messages where conversation_id = :'c0'), :'msg_before'::int,
  'set_group_notify writes no line');
select is(tests.events(:'fay', 'group.changed', :'c0'), :'ev_before'::int, 'set_group_notify broadcasts nothing');
select is((select count(*)::int from public.chat_group_rate_log where actor_id = :'fay'), 0, 'set_group_notify charges no rate');

select tests.act_as(:'rita');
select throws_ok(format($$ select public.set_group_notify(%L, false) $$, :'c0'), 'group_unavailable',
  'an outsider cannot set notifications');
reset role;
select tests.act_as(:'gus');
select throws_ok(format($$ select public.set_group_notify(%L, false) $$, :'c0'), 'group_member_hidden',
  'a hidden member cannot set notifications');
reset role;
select tests.act_as(null);
select throws_ok(format($$ select public.set_group_notify(%L, false) $$, :'c0'), 'not_signed_in',
  'nobody signed in sets no notification');
reset role;
select tests.act_as(:'ada');
select lives_ok(format($$ select public.remove_group_member(%L, %L) $$, :'c0', :'fay'), 'an admin removes Fay');
reset role;
select tests.act_as(:'fay');
select throws_ok(format($$ select public.set_group_notify(%L, true) $$, :'c0'), 'group_unavailable',
  'a removed member cannot set notifications');
reset role;

-- A non-admin member of a private group may use it too.
select tests.act_as(:'ben');
select lives_ok(format($$ select public.set_group_notify(%L, false) $$, :'gp'), 'a plain member sets notifications in a private group');
reset role;
select is((select notify from public.chat_group_members where conversation_id = :'gp' and member_id = :'ben'), false,
  'her own row is updated');

-- --------------------------------------------------- cap 200 (join) and cap 30 (private add)

select tests.fillers(200);
select array_to_string(array(select id from public.profiles where name ~ '^Z[0-9]{3}$' order by name limit 198), ',') as f198 \gset
select array_to_string(array(select id from public.profiles where name ~ '^Z[0-9]{3}$' order by name limit 199), ',') as f199 \gset
select array_to_string(array(select id from public.profiles where name ~ '^Z[0-9]{3}$' order by name limit 28), ',') as f028 \gset
select (select id from public.profiles where name ~ '^Z[0-9]{3}$' order by name offset 28 limit 1) as z029 \gset
select (select id from public.profiles where name ~ '^Z[0-9]{3}$' order by name offset 29 limit 1) as z030 \gset
select (select id from public.profiles where name ~ '^Z[0-9]{3}$' order by name offset 198 limit 1) as z199 \gset
select (select id from public.profiles where name ~ '^Z[0-9]{3}$' order by name offset 199 limit 1) as z200 \gset

-- A community of 199 (creator + 198): the 200th joins, the 201st is refused.
select tests.act_as(:'nia');
select public.create_community('Fast voll', 'Text', string_to_array(:'f198', ',')::uuid[], gen_random_uuid()) as capj \gset
reset role;
select is((select count(*)::int from public.chat_group_members where conversation_id = :'capj' and left_at is null), 199,
  'creator and 198 others: 199 active members');
select is((select coalesce(sum(n), 0)::int from public.chat_group_rate_log where actor_id = :'nia' and kind = 'add'), 0,
  'the 198 initial members are no add-rate charge');
select tests.act_as(:'z199');
select lives_ok(format($$ select public.join_community(%L) $$, :'capj'), 'the 200th member joins');
reset role;
select is((select count(*)::int from public.chat_group_members where conversation_id = :'capj' and left_at is null), 200,
  'the community is full at 200');
select is((select notify from public.chat_group_members where conversation_id = :'capj' and member_id = :'z199'), false,
  'the 200th joined with notify off');
select tests.act_as(:'z200');
select throws_ok(format($$ select public.join_community(%L) $$, :'capj'), 'group_too_many', 'the 201st member is refused');
reset role;
select is((select count(*)::int from public.chat_group_members where conversation_id = :'capj' and left_at is null), 200,
  'still 200 active members');
select is((select count(*)::int from public.chat_group_members where conversation_id = :'capj' and member_id = :'z200'), 0,
  'no row for the refused member');
select is((select coalesce(sum(n), 0)::int from public.chat_group_rate_log where actor_id = :'z200' and kind = 'join'), 0,
  'the refused join is not logged');
select is((select count(*)::int from public.messages where conversation_id = :'capj' and body = 'group_joined'), 1,
  'only the accepted join wrote a line');

-- A community created with 199 others is full at 200; add_group_members refuses the 201st (group_full).
select tests.act_as(:'ola');
select public.create_community('Voll', 'Text', string_to_array(:'f199', ',')::uuid[], gen_random_uuid()) as capc \gset
reset role;
select is((select count(*)::int from public.chat_group_members where conversation_id = :'capc' and left_at is null), 200,
  'creator and 199 others: 200, the most');
select is((select coalesce(sum(n), 0)::int from public.chat_group_rate_log where actor_id = :'ola' and kind = 'add'), 0,
  'no add-rate charge for the 199 initial members');
select tests.act_as(:'ola');
select throws_ok(format($$ select public.add_group_members(%L, array[%L]::uuid[]) $$, :'capc', :'z200'),
  'group_full', 'add_group_members refuses the 201st member of a public community');
reset role;
select is((select count(*)::int from public.chat_group_members where conversation_id = :'capc' and left_at is null), 200,
  'still 200 active members');
select is((select coalesce(sum(n), 0)::int from public.chat_group_rate_log where actor_id = :'ola' and kind = 'add'), 0,
  'the refused add charged nothing');

-- Private stays 30 with add_group_members.
select tests.act_as(:'quinn');
select public.create_group('Privat voll', string_to_array(:'f028', ',')::uuid[], gen_random_uuid()) as priv29 \gset
reset role;
select is((select count(*)::int from public.chat_group_members where conversation_id = :'priv29' and left_at is null), 29,
  'a private group of 29');
select tests.act_as(:'quinn');
select is(public.add_group_members(:'priv29', array[:'z029']::uuid[]), 1, 'the 30th is added to the private group');
select throws_ok(format($$ select public.add_group_members(%L, array[%L]::uuid[]) $$, :'priv29', :'z030'),
  'group_full', 'the 31st is refused: the private cap is still 30');
reset role;
select is((select count(*)::int from public.chat_group_members where conversation_id = :'priv29' and left_at is null), 30,
  'the private group holds 30 at most');
select is((select notify from public.chat_group_members where conversation_id = :'priv29' and member_id = :'z029'), true,
  'a member added to a private group keeps notify true');

-- ---------------------------------------------------------------- join rate: 30 a day

select tests.act_as(:'cleo');
select public.create_community('Beitritt', 'Text', null, gen_random_uuid()) as cr \gset
reset role;
insert into public.chat_group_rate_log (actor_id, kind, n) values (:'rita', 'join', 29);
select tests.act_as(:'rita');
select lives_ok(format($$ select public.join_community(%L) $$, :'cr'), 'the 30th join in a day is allowed');
reset role;
select is((select sum(n)::int from public.chat_group_rate_log where actor_id = :'rita' and kind = 'join'), 30,
  'the 30th join is logged');
select tests.act_as(:'rita');
select lives_ok(format($$ select public.leave_group(%L) $$, :'cr'), 'she leaves again');
select throws_ok(format($$ select public.join_community(%L) $$, :'cr'), 'group_rate_limited',
  'the 31st join in a rolling day is refused');
reset role;
select is((select sum(n)::int from public.chat_group_rate_log where actor_id = :'rita' and kind = 'join'), 30,
  'the refused join is not logged');
select is((select left_reason from public.chat_group_members where conversation_id = :'cr' and member_id = :'rita'),
  'left', 'her row stays left');
select is((select count(*)::int from public.messages where conversation_id = :'cr' and body = 'group_joined'), 1,
  'no line for the refused join');
insert into public.chat_group_rate_log (actor_id, kind, n) values (:'kim', 'join', 30);
select tests.act_as(:'kim');
select throws_ok(format($$ select public.join_community(%L) $$, :'cr'), 'group_rate_limited',
  'the join rate applies to the Orga admin too (only creating has the bypass)');
reset role;

-- ------------------------------------------- leave: handover and last-leave deletes

select tests.act_as(:'mia');
select public.create_community('Allein', 'Text', null, gen_random_uuid()) as m1 \gset
reset role;
select tests.act_as(:'mia');
select lives_ok(format($$ select public.leave_group(%L) $$, :'m1'), 'the last member leaves the community');
reset role;
select is((select count(*)::int from public.conversations where id = :'m1'), 0, 'the community conversation is deleted');
select is((select count(*)::int from public.chat_groups where conversation_id = :'m1'), 0, 'its chat_groups row too');
select is((select count(*)::int from public.chat_group_members where conversation_id = :'m1'), 0, 'and its membership rows');
select is((select count(*)::int from public.messages where conversation_id = :'m1'), 0, 'and its messages');

select tests.act_as(:'sara');
select public.create_community('Übergabe', 'Text', array[:'ben', :'cleo']::uuid[], gen_random_uuid()) as m2 \gset
reset role;
select tests.act_as(:'sara');
select lives_ok(format($$ select public.leave_group(%L) $$, :'m2'), 'the admin leaves the community');
reset role;
select is((select count(*)::int from public.chat_group_members where conversation_id = :'m2' and left_at is null), 2,
  'two members stay');
select is((select count(*)::int from public.chat_group_members where conversation_id = :'m2' and left_at is null and role = 'admin'), 1,
  'one of them took over as admin');
select is((select left_reason from public.chat_group_members where conversation_id = :'m2' and member_id = :'sara'),
  'left', 'the leaving admin has her left row');
select tests.act_as(:'ben');
select lives_ok(format($$ select public.leave_group(%L) $$, :'m2'), 'a member leaves');
reset role;
select is((select count(*)::int from public.chat_group_members where conversation_id = :'m2' and left_at is null), 1,
  'one member stays');
select is((select count(*)::int from public.chat_group_members where conversation_id = :'m2' and left_at is null and role = 'admin'), 1,
  'the last one is admin');
select tests.act_as(:'cleo');
select lives_ok(format($$ select public.leave_group(%L) $$, :'m2'), 'the last member leaves');
reset role;
select is((select count(*)::int from public.chat_groups where conversation_id = :'m2'), 0,
  'nobody left: the community is deleted');

-- ================================================================ communities part 2 (D5)

select tests.member('D5Admin') as d5a \gset
select tests.member('D5Member') as d5b \gset
select tests.member('D5Outsider') as d5c \gset
select tests.member('D5Left') as d5d \gset
select tests.member('D5DelAdmin') as d5e \gset
select tests.member('D5DelMember') as d5f \gset

create or replace function tests.discovery()
returns jsonb language sql as $$
  with x as (select c, row_number() over () as o from public.communities() c)
  select coalesce(jsonb_agg(to_jsonb(c) order by o), '[]'::jsonb) from x;
$$;
grant execute on function tests.discovery() to authenticated;

select tests.act_as(:'d5a');
select public.create_community('D5 Alpha', 'Alpha-Beschreibung', array[:'d5b', :'d5d']::uuid[], gen_random_uuid()) as alpha \gset
select public.create_community('D5 Gamma', 'Gamma-Beschreibung', array[:'d5c']::uuid[], gen_random_uuid()) as gamma \gset
select tests.act_as(:'d5b');
select public.create_community('D5 Beta', 'Beta-Beschreibung', null, gen_random_uuid()) as beta \gset
reset role;

select tests.act_as(:'d5d');
select lives_ok(format($$ select public.leave_group(%L) $$, :'alpha'), 'a member leaves the community');
reset role;

select tests.act_as(:'d5a');
select (public.send_message(:'alpha', 'GEHEIMNACHICHT', gen_random_uuid())).id as d5msg \gset
reset role;

update public.chat_groups set created_at = now() - interval '4 days', photo_path = format('%s/photo-1234.jpg', :'alpha')
 where conversation_id = :'alpha';
update public.chat_groups set created_at = now() - interval '4 days' where conversation_id = :'gamma';
update public.chat_groups set created_at = now() - interval '2 days' where conversation_id = :'beta';
update public.messages set created_at = now() - interval '4 days' where conversation_id in (:'alpha', :'gamma');
delete from public.messages where conversation_id = :'beta';
select is((select count(*)::int from public.chat_group_members where conversation_id = :'alpha'), 3,
  'the left row still exists in the table');

-- Discovery as a non-member of Alpha/Beta, member of Gamma (the oldest): joined first, then recent activity,
-- then newest, then id; a community without a message has a null last_message_at.
select tests.act_as(:'d5c');
select is(tests.discovery() -> 0 ->> 'conversation_id', :'gamma', 'the joined community is first even with the oldest activity');
select is(tests.discovery() -> 0 ->> 'joined', 'true', 'the joined flag is true for her community');
select is((select o from jsonb_array_elements(tests.discovery()) with ordinality t(e, o) where e ->> 'conversation_id' = :'alpha'::text) <
          (select o from jsonb_array_elements(tests.discovery()) with ordinality t(e, o) where e ->> 'conversation_id' = :'beta'::text), true,
  'the others by last_message_at descending, a null last');
select is((select e ->> 'last_message_at' from jsonb_array_elements(tests.discovery()) e where e ->> 'conversation_id' = :'beta'::text),
  null, 'a community with no message has a null last_message_at');
select is((select e ->> 'last_message_at' from jsonb_array_elements(tests.discovery()) e where e ->> 'conversation_id' = :'gamma'::text) is not null,
  true, 'a community with a message has its last_message_at');
select is((select e ->> 'title' from jsonb_array_elements(tests.discovery()) e where e ->> 'conversation_id' = :'gamma'::text),
  'D5 Gamma', 'discovery carries the title');
select is((select e ->> 'description' from jsonb_array_elements(tests.discovery()) e where e ->> 'conversation_id' = :'gamma'::text),
  'Gamma-Beschreibung', 'and the description');
select is((select e ->> 'member_count' from jsonb_array_elements(tests.discovery()) e where e ->> 'conversation_id' = :'gamma'::text),
  '2', 'and the active member count');
select is((select e ->> 'photo_path' from jsonb_array_elements(tests.discovery()) e where e ->> 'conversation_id' = :'alpha'::text),
  format('%s/photo-1234.jpg', :'alpha'), 'and the picture path');
select is((select e ->> 'member_count' from jsonb_array_elements(tests.discovery()) e where e ->> 'conversation_id' = :'alpha'::text),
  '2', 'a member who left is not counted (raw active rows only)');
select is((select e ->> 'member_count' from jsonb_array_elements(tests.discovery()) e where e ->> 'conversation_id' = :'beta'::text),
  '1', 'a one-member community counts one');
select is((select e ->> 'joined' from jsonb_array_elements(tests.discovery()) e where e ->> 'conversation_id' = :'alpha'::text),
  'false', 'a non-member sees joined false');
select is((select array_agg(k order by k) from jsonb_object_keys(tests.discovery() -> 0) k),
  array['conversation_id', 'created_at', 'description', 'joined', 'last_message_at', 'member_count', 'photo_path', 'title'],
  'a discovery row carries eight fields and no roster or text');
select ok(tests.discovery()::text not like '%GEHEIMNACHICHT%' and tests.discovery()::text not like '%D5Member%',
  'no message text and no member name in the discovery payload');
select ok(not (tests.discovery() -> 0 ? 'members') and not (tests.discovery() -> 0 ? 'messages'),
  'no roster and no message list');

select is((select to_jsonb(p) from public.community_public(:'alpha') p),
          (select e from jsonb_array_elements(tests.discovery()) e where e ->> 'conversation_id' = :'alpha'::text),
          'the public preview of one community is the same row for a non-member');
select is((select count(*)::int from public.community_public(:'gamma')), 1, 'one row for a community');
select is((select joined from public.community_public(:'gamma')), true, 'the preview says she is joined');
select is((select count(*)::int from public.community_public(:'gp')), 0, 'a private group has no public preview');
select is((select count(*)::int from public.community_public(gen_random_uuid())), 0, 'an unknown conversation has no preview');

select is(public.group_photo_readable(format('%s/photo-1234.jpg', :'alpha')), true, 'a non-member may sign a public community picture');
select is(public.group_photo_readable(format('%s/photo-1234.jpg', :'gp')), false, 'a non-member may not sign a private group picture');

reset role;
select tests.act_as(null);
select throws_ok($$ select * from public.communities() $$, 'not_signed_in', 'nobody signed in lists no community');
select throws_ok(format($$ select * from public.community_public(%L) $$, :'alpha'), 'not_signed_in', 'nor previews one');
reset role;
select tests.act_as(:'gus');
select throws_ok($$ select * from public.communities() $$, 'group_member_hidden', 'a hidden admin lists no community');
reset role;
select tests.act_as(:'hal');
select throws_ok($$ select * from public.communities() $$, 'group_not_allowed', 'an unfinished profile lists no community');
select is(public.group_photo_readable(format('%s/photo-1234.jpg', :'alpha')), false, 'an unfinished profile signs no community picture');
reset role;
select tests.act_as(:'ivy');
select throws_ok($$ select * from public.communities() $$, 'group_not_allowed', 'a banned member lists no community');
select throws_ok(format($$ select * from public.community_public(%L) $$, :'alpha'), 'group_not_allowed', 'nor previews one');
select is(public.group_photo_readable(format('%s/photo-1234.jpg', :'alpha')), false, 'a banned member signs no community picture');
reset role;
select tests.act_as(:'gus');
select is(public.group_photo_readable(format('%s/photo-1234.jpg', :'alpha')), false, 'a hidden member signs no community picture');
reset role;
set local role anon;
select throws_ok($$ select * from public.communities() $$, '42501', null, 'anon cannot list communities');
select throws_ok(format($$ select * from public.community_public(%L) $$, :'alpha'), '42501', null, 'nor preview one');
reset role;

select ok(has_function_privilege('authenticated', 'public.communities()', 'execute')
          and not has_function_privilege('anon', 'public.communities()', 'execute'),
  'communities is for authenticated, not anon');
select ok(has_function_privilege('authenticated', 'public.community_public(uuid)', 'execute')
          and not has_function_privilege('anon', 'public.community_public(uuid)', 'execute'),
  'community_public is for authenticated, not anon');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname in ('communities', 'community_public')
              and coalesce(p.proconfig, '{}') @> array['search_path=public, pg_catalog']::text[]),
  2, 'both carry their own search_path');

-- group_info: old keys and order stay; the three new fields at the end for private and public.
select tests.act_as(:'d5c');
select is((public.group_info(:'gamma') ->> 'visibility'), 'public', 'group_info: a community says public');
select is((public.group_info(:'gamma') ->> 'description'), 'Gamma-Beschreibung', 'with its description');
select is((public.group_info(:'gamma') ->> 'notify'), 'false', 'and her own notification switch (off by default)');
select throws_ok(format($$ select public.group_info(%L) $$, :'alpha'), 'group_unavailable', 'a non-member still gets no group_info');
select lives_ok(format($$ select public.set_group_notify(%L, true) $$, :'gamma'), 'she turns notifications on');
select is((public.group_info(:'gamma') ->> 'notify'), 'true', 'group_info shows her switch on');
reset role;
select tests.act_as(:'d5a');
select is((public.group_info(:'alpha') ->> 'visibility'), 'public', 'a creator sees the community visibility');
select is((public.group_info(:'alpha') ->> 'description'), 'Alpha-Beschreibung', 'and description');
select is((public.group_info(:'alpha') ->> 'notify'), 'true', 'the creator notifies by default');
reset role;
select tests.act_as(:'ben');
select is((public.group_info(:'gp') ->> 'visibility'), 'private', 'a private group says private');
select is((public.group_info(:'gp') ->> 'description'), null, 'with a null description');
select is((public.group_info(:'gp') ->> 'notify'), 'false', 'and the caller''s own notify value');
reset role;

-- No buddy reads in a community: old clients and direct row entry.
insert into public.buddy_reads (conversation_id, book_title, created_by)
values (:'alpha', 'Alt', :'d5a') returning id as altread \gset
select tests.act_as(:'d5a');
select throws_ok(format($$ select public.create_buddy_read(%L, '{"title":"Emma"}', gen_random_uuid()) $$, :'alpha'),
  'community_not_allowed', 'no buddy read starts in a community');
select throws_ok(format($$ select public.add_buddy_chapter(%L, 'Kapitel 1') $$, :'altread'),
  'community_not_allowed', 'no chapter is added to a community read');
select throws_ok(format($$ select public.set_buddy_chapters(%L, 'count', 2) $$, :'altread'),
  'community_not_allowed', 'nor divided (the same manage gate)');
select throws_ok(format($$ select public.finish_buddy_read(%L) $$, :'altread'),
  'community_not_allowed', 'nor finished');
select throws_ok(format($$ select public.set_buddy_mark(%L, 0) $$, :'altread'),
  'community_not_allowed', 'nor marked');
select throws_ok(format($$ select public.buddy_read(%L) $$, :'altread'),
  'buddy_read_unavailable', 'buddy_read returns nothing for a community');
select is(public.group_buddy_reads(:'alpha'), '[]'::jsonb, 'the buddy list of a community is empty');
reset role;
select throws_ok(format($$ select public.buddy_read_manage(%L) $$, :'altread'),
  'community_not_allowed', 'buddy_read_manage itself refuses the community');

select tests.act_as(:'d5a');
select public.create_group('D5 Privat', array[:'d5b', :'d5c']::uuid[], gen_random_uuid()) as priv \gset
select public.create_buddy_read(:'priv', '{"title":"Emma"}', gen_random_uuid()) as privread \gset
select is(jsonb_typeof(public.buddy_read(:'privread')), 'object', 'a private group''s buddy read still reads');
select is(jsonb_array_length(public.group_buddy_reads(:'priv')), 1, 'and still lists');
reset role;

-- Moderation: a community message reports as any group message; no new label, no group name.
select tests.act_as(:'d5b');
select lives_ok(format($$ select public.report_chat_message(%L, 'spam', 'D5 Meldung') $$, :'d5msg'),
  'a message in a community is reported as any group message');
reset role;
select id as d5report from public.reports where message_id = :'d5msg' \gset
select tests.act_as(:'kim');
select ok(exists (select 1 from public.admin_reports() where from_message and reported_id = :'d5a'),
  'the report queue names it as a message report');
select is(public.admin_report(:'d5report') #>> '{message,excerpt}', 'GEHEIMNACHICHT', 'with the excerpt, as before');
select is((select array_agg(k order by k) from jsonb_object_keys(public.admin_report(:'d5report') -> 'message') k),
  array['created_at', 'deleted', 'excerpt', 'from_buddy_read', 'hidden', 'id'],
  'no new type label or group field in the report');
select ok(public.admin_report(:'d5report')::text not like '%D5 Alpha%', 'and no group name in the report');
reset role;

-- Export: memberships under groups; visibility/notify are app settings and not exported.
select tests.act_as(:'d5b');
select ok(exists (select 1 from jsonb_array_elements(public.export_my_data() -> 'groups') g
                   where g ->> 'conversation_id' = :'alpha'::text and g ->> 'title' = 'D5 Alpha'),
  'export_my_data lists a community membership under groups');
select ok(not exists (select 1 from jsonb_array_elements(public.export_my_data() -> 'groups') g
                       where g ? 'visibility' or g ? 'notify'),
  'and exports no visibility or notify (app settings)');
reset role;

-- Deletion: handover in a community, and the last member deletes it.
select tests.act_as(:'d5e');
select public.create_community('D5 Löschen', 'Text', array[:'d5f']::uuid[], gen_random_uuid()) as delc \gset
select lives_ok($$ select public.delete_my_account() $$, 'the admin of a community deletes her account');
reset role;
select is((select role from public.chat_group_members where conversation_id = :'delc' and member_id = :'d5f'), 'admin',
  'the remaining member takes over the community');
select is((select created_by from public.chat_groups where conversation_id = :'delc'), null::uuid, 'the community has no maker');
select tests.act_as(:'d5f');
select lives_ok($$ select public.delete_my_account() $$, 'the last member deletes hers');
reset role;
select is((select count(*)::int from public.chat_groups where conversation_id = :'delc')
        + (select count(*)::int from public.conversations where id = :'delc'), 0,
  'a community left with nobody is deleted');

select * from finish();
rollback;
