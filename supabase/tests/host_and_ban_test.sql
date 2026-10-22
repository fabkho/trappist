-- The host and the ban (M5, #25):
--   supabase test db
--
-- As real members, the host and admins (`set local role authenticated` +
-- request.jwt.claims). The host: at most one, always an admin, set only
-- server-side, shown to members as is_host; she alone opens a conversation
-- without a connection, which then follows the usual rules (a member replies,
-- may block her, the rate limit holds). The ban: invisible both ways on every
-- read path, refused on every request (the PostgREST guard), not let back in by
-- GoTrue, her address refused at signup; reversible. Never absolute counts: the
-- seed's members and host are in the database too.

begin;
select plan(93);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('HOSTBAN', 'host and ban tests', 100);

create or replace function tests.signup(p_email text, p_meta jsonb, p_confirmed boolean default true)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          p_email, '{"terms_accepted":true}'::jsonb || p_meta,
          case when p_confirmed then now() end, now(), now());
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

create or replace function tests.as_server()
returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
end;
$$;

insert into public.weekends (id, title, starts_on, ends_on, location)
  values ('4b4b4b4b-0000-4000-8000-000000000001', 'Gastgeberinwochenende', '2026-05-01', '2026-05-03', 'Eifel');

create or replace function tests.member(p_name text, p_complete boolean default true)
returns uuid language plpgsql as $$
declare v_id uuid;
begin
  v_id := tests.signup(lower(p_name) || '-' || gen_random_uuid() || '@example.com',
                       jsonb_build_object('name', p_name, 'invite_code', 'HOSTBAN'));
  update public.profiles
     set birth_date = '1985-06-15', city = 'Leipzig', lat = 51.3397, lng = 12.3731, genres = array['lyrik']
   where id = v_id;
  insert into public.profile_weekends (profile_id, weekend_id)
    values (v_id, '4b4b4b4b-0000-4000-8000-000000000001');
  insert into public.books (profile_id, kind, position, title) values (v_id, 'top', 1, 'Emma');
  if p_complete then
    update public.profiles set completed_at = now() where id = v_id;
  end if;
  return v_id;
end;
$$;

select tests.member('Nina')  as nina_id \gset
select tests.member('Olga')  as olga_id \gset
select tests.member('Petra') as petra_id \gset
select tests.member('Ana')   as ana_id \gset
select tests.member('Bea')   as bea_id \gset
select tests.member('Cleo')  as cleo_id \gset
select tests.member('Dora')  as dora_id \gset
select tests.member('Eva')   as eva_id \gset
select tests.member('Ines', false) as ines_id \gset
select email as dora_email from auth.users where id = :'dora_id' \gset

grant usage on schema tests to authenticated;

-- The seed's host steps aside inside this transaction; Nina hosts, Olga and
-- Petra organise. Made the way the README says: without a JWT.
update public.accounts set is_host = false where is_host;
update public.accounts set role = 'admin' where id in (:'nina_id', :'olga_id', :'petra_id');
update public.accounts set is_host = true where id = :'nina_id';

-- ====================================================================== host

-- ------------------------------------------------------------ the one host

select throws_ok(format($$ update public.accounts set is_host = true where id = %L $$, :'olga_id'),
  '23505', null, 'there is at most one host');
select throws_ok(format($$ update public.accounts set is_host = true, role = 'member' where id = %L $$, :'nina_id'),
  '23514', null, 'the host is an admin: she cannot be made a member');
select throws_ok(format($$ update public.accounts set is_host = false where id = %L $$, :'nina_id') ||
                 format($$; update public.accounts set is_host = true where id = %L $$, :'ana_id'),
  '23514', null, 'and a member cannot be made the host');

select tests.act_as(:'olga_id');
select throws_ok(format($$ update public.accounts set is_host = true where id = %L $$, :'olga_id'),
  '42501', null, 'an admin cannot make herself the host through the API (no grant)');
select tests.act_as(:'nina_id');
select throws_ok(format($$ update public.accounts set is_host = false where id = %L $$, :'nina_id'),
  '42501', null, 'nor can the host step down through it');
-- Inside a function running as the table owner the grant no longer holds; the
-- guard does: a request token is never trusted with the flag.
reset role;
select throws_ok(format($$ update public.accounts set is_host = false where id = %L $$, :'nina_id'),
  '42501', 'host_change_forbidden', 'even as the owner, with an admin''s token the flag stays');
select tests.as_server();

-- ----------------------------------------------------------- shown to members

select tests.act_as(:'ana_id');
select is((select is_host from public.map_members() where id = :'nina_id'), true,
  'the map says who the host is');
select is((select is_host from public.map_members() where id = :'olga_id'), false,
  'and that another admin is not');
select is((select is_host from public.member_profile(:'nina_id')), true, 'so does her profile sheet');
select ok(not exists (select 1 from public.map_members() m where m::text like '%1985-06-15%'),
  'the map carries no date of birth');

-- -------------------------------------------------- opening a conversation

select throws_ok(format($$ select public.host_open_conversation(%L) $$, :'bea_id'),
  '42501', 'host_only', 'a member cannot open a conversation without a connection');
select tests.act_as(:'olga_id');
select throws_ok(format($$ select public.host_open_conversation(%L) $$, :'bea_id'),
  '42501', 'host_only', 'nor can an admin who is not the host');
select ok(not has_function_privilege('anon', 'public.host_open_conversation(uuid)', 'execute'),
  'nor a visitor');

select tests.act_as(:'nina_id');
select throws_ok(format($$ select public.host_open_conversation(%L) $$, :'nina_id'),
  '23514', 'host_member_unavailable', 'not with herself');
select throws_ok(format($$ select public.host_open_conversation(%L) $$, :'ines_id'),
  '23514', 'host_member_unavailable', 'not with a member still in the wizard');
select throws_ok(format($$ select public.host_open_conversation(%L) $$, gen_random_uuid()),
  '23514', 'host_member_unavailable', 'not with nobody');

select public.host_open_conversation(:'ana_id') as host_ana \gset
select is(public.host_open_conversation(:'ana_id'), :'host_ana'::uuid,
  'opening it again is the same conversation');
reset role;
select is((select row(kind, connection_id is null)::text from public.conversations where id = :'host_ana'),
  row('host', true)::text, 'a host conversation, without a connection');
select is((select body from public.messages where conversation_id = :'host_ana' and kind = 'system'),
  'host_opened', 'opened with a quiet system line');
select is((select count(*)::int from public.connections
            where least(requester_id, addressee_id) = least(:'nina_id'::uuid, :'ana_id'::uuid)
              and greatest(requester_id, addressee_id) = greatest(:'nina_id'::uuid, :'ana_id'::uuid)), 0,
  'and no connection was made for it');

select tests.act_as(:'ana_id');
select is((select (e ->> 'is_host')::boolean from jsonb_array_elements(public.inbox() -> 'conversations') e
            where e ->> 'conversation_id' = :'host_ana'), true,
  'it is in Ana''s inbox, from the host');
select is((select row(member_id, name, is_host)::text from public.conversation_info(:'host_ana')),
  row(:'nina_id'::uuid, 'Nina', true)::text, 'the chat''s head names the host');
select is(public.conversation_with(:'nina_id'), :'host_ana'::uuid, 'and the sheet finds it');
select lives_ok(format($$ select public.send_message(%L, 'Danke dir!', 'c0000000-0000-4000-8000-0000000000a1') $$,
                       :'host_ana'), 'Ana replies');
select tests.act_as(:'nina_id');
select lives_ok(format($$ select public.send_message(%L, 'Alles Gute!', 'c0000000-0000-4000-8000-0000000000b1') $$,
                       :'host_ana'), 'the host writes');
select is((select id from public.send_message(:'host_ana', 'Alles Gute!', 'c0000000-0000-4000-8000-0000000000b1')),
          (select id from public.messages where client_id = 'c0000000-0000-4000-8000-0000000000b1'),
  'a retried send is the same message');
reset role;
insert into public.messages (conversation_id, sender_id, kind, body, client_id, created_at)
select :'host_ana', :'nina_id', 'text', 'x', gen_random_uuid(), now() from generate_series(1, 30);
select tests.act_as(:'nina_id');
select throws_ok(format($$ select public.send_message(%L, 'Noch eine', gen_random_uuid()) $$, :'host_ana'),
  '23514', 'message_rate_limited', 'the rate limit holds for the host too');
reset role;
delete from public.messages where conversation_id = :'host_ana' and body = 'x';

-- ------------------------------------------------------- a block, both ways

select tests.act_as(:'ana_id');
select public.block_member(:'nina_id');
select ok(not exists (select 1 from jsonb_array_elements(public.inbox() -> 'conversations') e
                       where e ->> 'conversation_id' = :'host_ana'),
  'a member may block the host: the conversation is gone from her inbox');
select tests.act_as(:'nina_id');
select throws_ok(format($$ select public.host_open_conversation(%L) $$, :'ana_id'),
  '23514', 'host_member_unavailable', 'and the host cannot open it again');
select throws_ok(format($$ select public.send_message(%L, 'Hallo?', gen_random_uuid()) $$, :'host_ana'),
  '23514', 'message_conversation_unavailable', 'nor write into it');
select tests.act_as(:'ana_id');
select public.unblock_member(:'nina_id');
select tests.act_as(:'nina_id');
select is(public.host_open_conversation(:'ana_id'), :'host_ana'::uuid, 'unblocked, it is back with its history');

-- ------------------------------------------------- connecting afterwards

select public.host_open_conversation(:'bea_id') as host_bea \gset
select tests.act_as(:'bea_id');
select public.request_connection(:'nina_id') as nb_conn \gset
select tests.act_as(:'nina_id');
select public.respond_connection(:'nb_conn', true);
reset role;
select is((select count(*)::int from public.conversations
            where member_a = least(:'nina_id'::uuid, :'bea_id'::uuid)
              and member_b = greatest(:'nina_id'::uuid, :'bea_id'::uuid)), 1,
  'connecting later joins the host conversation instead of opening a second');
select is((select connection_id from public.conversations where id = :'host_bea'), :'nb_conn'::uuid,
  'which now belongs to the connection');
select tests.act_as(:'bea_id');
select is(public.conversation_with(:'nina_id'), :'host_bea'::uuid, 'one conversation to find');

-- ---------------------------------------------------------- a member leaves

select tests.act_as(:'nina_id');
select public.host_open_conversation(:'cleo_id') as host_cleo \gset
select tests.as_server();
delete from auth.users where id = :'cleo_id';
select tests.act_as(:'nina_id');
select is((select (e ->> 'departed')::boolean from jsonb_array_elements(public.inbox() -> 'conversations') e
            where e ->> 'conversation_id' = :'host_cleo'), true,
  'when the member deletes her account, the host keeps the conversation, read-only');
select throws_ok(format($$ select public.send_message(%L, 'Hallo?', gen_random_uuid()) $$, :'host_cleo'),
  '23514', 'message_conversation_unavailable', 'and writes into it no more');

-- ======================================================================= ban

select tests.as_server();
insert into public.connections (requester_id, addressee_id, status, responded_at)
  values (:'eva_id', :'dora_id', 'accepted', now()), (:'dora_id', :'bea_id', 'pending', null);
select v.id as ed_conv from public.conversations v join public.connections c on c.id = v.connection_id
 where c.requester_id = :'eva_id' and c.addressee_id = :'dora_id' \gset
select id as db_conn from public.connections where requester_id = :'dora_id' and addressee_id = :'bea_id' \gset
insert into auth.sessions (id, user_id) values (gen_random_uuid(), :'dora_id');
insert into storage.objects (bucket_id, name, owner, owner_id)
  values ('avatars', :'eva_id' || '/avatar.jpg', :'eva_id', :'eva_id');

-- ---------------------------------------------------------------- the rules

select tests.act_as(:'ana_id');
select throws_ok(format($$ select public.ban_member(%L) $$, :'dora_id'), '42501', 'admin_only',
  'a member bans nobody');
select ok(not has_function_privilege('anon', 'public.ban_member(uuid, text)', 'execute'), 'nor does a visitor');
select tests.act_as(:'olga_id');
select throws_ok(format($$ select public.ban_member(%L) $$, :'olga_id'), '23514', 'admin_ban_self',
  'an admin cannot ban herself');
select throws_ok(format($$ select public.ban_member(%L) $$, :'nina_id'), '23514', 'admin_ban_host',
  'nobody bans the host');
select throws_ok(format($$ select public.ban_member(%L) $$, gen_random_uuid()), 'P0002', 'admin_member_unavailable',
  'nor somebody who does not exist');
select throws_ok(format($$ select public.ban_member(%L, %L) $$, :'dora_id', repeat('x', 501)),
  '23514', 'admin_ban_reason_too_long', 'a reason is at most 500 characters');

select lives_ok(format($$ select public.ban_member(%L, 'Spam') $$, :'dora_id'), 'Olga bans Dora');
select is(public.ban_member(:'dora_id'), (select banned_at from public.accounts where id = :'dora_id'),
  'banning again changes nothing');

-- --------------------------------------------------------- what it records

select tests.as_server();
select is((select row(banned_by, ban_reason)::text from public.accounts where id = :'dora_id'),
  row(:'olga_id'::uuid, 'Spam')::text, 'the account is locked: by whom, why');
select ok(exists (select 1 from public.profiles where id = :'dora_id' and completed_at is not null),
  'and her data is kept');
select ok(exists (select 1 from public.banned_emails where email = :'dora_email'::citext and member_id = :'dora_id'),
  'her address is blocked');
select ok((select banned_until > now() + interval '50 years' from auth.users where id = :'dora_id'),
  'GoTrue refuses her from now on (banned_until)');
select is((select count(*)::int from auth.sessions where user_id = :'dora_id'), 0, 'her sessions are ended');
select ok(exists (select 1 from public.admin_log where action = 'member_banned' and target_id = :'dora_id'
                   and actor_id = :'olga_id' and detail ->> 'reason' = 'Spam'),
  'and the Protokoll says so');

-- ------------------------------------------------------ invisible, both ways

select tests.act_as(:'eva_id');
select ok(not exists (select 1 from public.map_members() where id = :'dora_id'), 'she is off the map');
select is((select count(*)::int from public.member_profile(:'dora_id')), 0, 'has no profile sheet');
select ok(not exists (select 1 from jsonb_array_elements(public.inbox() -> 'conversations') e
                       where e ->> 'conversation_id' = :'ed_conv'),
  'their conversation is gone from the inbox');
select throws_ok(format($$ select * from public.conversation_messages(%L) $$, :'ed_conv'),
  '23514', 'message_conversation_unavailable', 'and cannot be read');
select throws_ok(format($$ select public.send_message(%L, 'Hallo?', gen_random_uuid()) $$, :'ed_conv'),
  '23514', 'message_conversation_unavailable', 'or written into');
select is((select state from public.connection_state(:'dora_id')), 'none', 'the connection reads none');
select is((select count(*)::int from public.profiles where id = :'dora_id'), 0, 'the table hides her too');
select tests.act_as(:'bea_id');
select ok(not exists (select 1 from jsonb_array_elements(public.inbox() -> 'incoming') e
                       where e ->> 'member_id' = :'dora_id'),
  'her request is gone');
select throws_ok(format($$ select public.request_connection(%L) $$, :'dora_id'),
  '23514', 'connection_member_unavailable', 'nobody can ask her');
select throws_ok(format($$ select public.respond_connection(%L, true) $$, :'db_conn'),
  'P0002', 'connection_not_found', 'nor answer what she asked');
select tests.act_as(:'nina_id');
select throws_ok(format($$ select public.host_open_conversation(%L) $$, :'dora_id'),
  '23514', 'host_member_unavailable', 'not even the host');

-- ---------------------------------------------------- her old token refused

select tests.act_as(:'dora_id');
select throws_ok($$ select public.api_request_guard() $$, '42501', 'account_banned',
  'every API request of hers is refused first (db_pre_request)');
select is((select count(*)::int from public.map_members()), 0, 'her map is empty');
select is(jsonb_array_length(public.inbox() -> 'conversations'), 0, 'so is her inbox');
select throws_ok(format($$ select public.send_message(%L, 'Hallo?', gen_random_uuid()) $$, :'ed_conv'),
  '23514', 'message_conversation_unavailable', 'she writes to nobody');
select throws_ok(format($$ select public.request_connection(%L) $$, :'eva_id'),
  '23514', 'connection_member_unavailable', 'and asks nobody');
select ok(public.caller_banned(), 'Realtime and Storage ask caller_banned()');
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name, owner, owner_id) values ('avatars', %L, auth.uid(), auth.uid()) $$,
         :'dora_id' || '/avatar.jpg'),
  '42501', null, 'she uploads no photo');
select tests.act_as(:'eva_id');
select lives_ok($$ select public.api_request_guard() $$, 'the guard lets everybody else through');

select tests.as_server();
select ok(exists (
  select 1 from pg_db_role_setting s join pg_database d on d.oid = s.setdatabase
   where s.setrole = 'authenticator'::regrole and d.datname = current_database()
     and 'pgrst.db_pre_request=public.api_request_guard' = any(s.setconfig)),
  'PostgREST runs the guard before every request');
select is((select count(*)::int from pg_policies
            where policyname in ('realtime_not_banned', 'objects_not_banned') and permissive = 'RESTRICTIVE'), 2,
  'Realtime channels and Storage refuse her through restrictive policies');

-- ------------------------------------------------------------ banned admin

select tests.act_as(:'olga_id');
select public.ban_member(:'petra_id');
select tests.act_as(:'petra_id');
select is((select row(is_admin, is_host)::text from public.my_role()), row(false, false)::text,
  'a banned admin is no admin');
select throws_ok($$ select public.admin_overview() $$, '42501', 'admin_only', 'and reads nothing of the Orga');
select tests.act_as(:'olga_id');
select public.unban_member(:'petra_id');

-- ------------------------------------------------------------- her groups

-- Fia is the admin of a group with Gus and Hal; Hal is the longest member after her. Banning a member who is no admin
-- changes no role; banning the only admin gives the longest member the role, tells the others, and unban tells them again.
select tests.as_server();
select tests.member('Fia') as fia_id \gset
select tests.member('Gus') as gus_id \gset
select tests.member('Hal') as hal_id \gset
insert into public.connections (requester_id, addressee_id, status, responded_at)
values (:'fia_id', :'gus_id', 'accepted', now()), (:'fia_id', :'hal_id', 'accepted', now());
select tests.act_as(:'fia_id');
select public.create_group('Bannkreis', array[:'gus_id', :'hal_id']::uuid[], gen_random_uuid()) as grp \gset
select tests.as_server();
update public.chat_group_members set joined_at = now() - interval '2 days' where conversation_id = :'grp' and member_id = :'hal_id';
select count(*)::int as ev0 from realtime.messages where event = 'group.changed' and payload ->> 'conversation_id' = :'grp' \gset

select tests.act_as(:'olga_id');
select public.ban_member(:'gus_id');
select tests.as_server();
select is((select string_agg(p.name || '=' || m.role, ' ' order by m.role, p.name) from public.chat_group_members m
             join public.profiles p on p.id = m.member_id where m.conversation_id = :'grp'), 'Fia=admin Gus=member Hal=member',
  'banning a member who is no admin changes no role');
select is((select count(*)::int from realtime.messages where event = 'group.changed' and payload ->> 'conversation_id' = :'grp') - :ev0, 2,
  'the two who are still in are told, so her row leaves their member list');
select tests.act_as(:'olga_id');
select public.unban_member(:'gus_id');
select tests.as_server();
select is((select count(*)::int from realtime.messages where event = 'group.changed' and payload ->> 'conversation_id' = :'grp') - :ev0, 5,
  'and all three when she is back');

select tests.act_as(:'olga_id');
select public.ban_member(:'fia_id');
select tests.as_server();
select is((select string_agg(p.name || '=' || m.role, ' ' order by m.role, p.name) from public.chat_group_members m
             join public.profiles p on p.id = m.member_id where m.conversation_id = :'grp'), 'Fia=admin Hal=admin Gus=member',
  'banning the only admin makes the longest member admin: Hal (Fia keeps her row and her role for her unban)');
select is((select string_agg(m.body || '>' || p.name, ' ') from public.messages m join public.profiles p on p.id = m.subject_id
            where m.conversation_id = :'grp' and m.body = 'group_admin'), 'group_admin>Hal', 'and the group says so');
select tests.act_as(:'hal_id');
select is(public.rename_group(:'grp', 'Hals Kreis'), 'Hals Kreis', 'she acts as admin at once');
select tests.act_as(:'olga_id');
select public.unban_member(:'fia_id');
select tests.as_server();
select is((select string_agg(p.name || '=' || m.role, ' ' order by m.role, p.name) from public.chat_group_members m
             join public.profiles p on p.id = m.member_id where m.conversation_id = :'grp'), 'Fia=admin Hal=admin Gus=member',
  'unbanned: Fia is an admin again, beside Hal');
-- Whatever the role of whom a ban hits, it looks for an active admin under the lock: a group that lost its admin some
-- other way (made so by hand here) is healed by the next ban, of a member who is no admin.
select tests.as_server();
update public.chat_group_members set role = 'member' where conversation_id = :'grp';
select tests.act_as(:'olga_id');
select public.ban_member(:'gus_id');
select tests.as_server();
select is((select count(*)::int from public.chat_group_members where conversation_id = :'grp' and role = 'admin'), 1,
  'a ban of a member with no role at all gives a group without an admin its stand-in');
select tests.act_as(:'olga_id');
select public.unban_member(:'gus_id');

-- ---------------------------------------------------------------- unbanned

select lives_ok(format($$ select public.unban_member(%L) $$, :'dora_id'), 'Olga lifts the ban');
select lives_ok(format($$ select public.unban_member(%L) $$, :'dora_id'), 'twice is harmless');
select tests.act_as(:'eva_id');
select ok(exists (select 1 from public.map_members() where id = :'dora_id'), 'she is back on the map');
select ok(exists (select 1 from jsonb_array_elements(public.inbox() -> 'conversations') e
                   where e ->> 'conversation_id' = :'ed_conv'),
  'with their conversation');
select tests.act_as(:'dora_id');
select lives_ok($$ select public.api_request_guard() $$, 'her requests go through again');
select tests.as_server();
select ok(not exists (select 1 from public.banned_emails where email = :'dora_email'::citext),
  'her address is free again');
select is((select banned_until from auth.users where id = :'dora_id'), null, 'and GoTrue lets her in');
select ok(exists (select 1 from public.admin_log where action = 'member_unbanned' and target_id = :'dora_id'),
  'logged');

-- --------------------------------------------- the address, also for a new account

select tests.act_as(:'olga_id');
select public.ban_member(:'dora_id');
select tests.as_server();
delete from auth.users where id = :'dora_id';
select ok(exists (select 1 from public.banned_emails where email = :'dora_email'::citext and member_id is null),
  'the address stays blocked after the account is gone');
select throws_ok(
  format($$ select tests.signup(%L, '{"invite_code":"HOSTBAN"}'::jsonb) $$, upper(:'dora_email')),
  '23514', 'email_banned', 'and a new account with it is refused, whatever the case');
select throws_ok(
  format($$ select tests.signup(%L, '{"invite_code":"HOSTBAN"}'::jsonb, false) $$, :'dora_email'),
  '23514', 'email_banned', 'already when the code is asked for');

select tests.signup('spaet-' || gen_random_uuid() || '@example.com', '{"invite_code":"HOSTBAN"}'::jsonb, false)
  as late_id \gset
insert into public.banned_emails (email) select email from auth.users where id = :'late_id';
select throws_ok(format($$ update auth.users set email_confirmed_at = now() where id = %L $$, :'late_id'),
  '23514', 'email_banned', 'and when the address is proved, if the ban came in between');

select * from finish();
rollback;
