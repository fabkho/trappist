-- An admin hides her profile from members (spec 3, 4.5, 4.6):
--   supabase test db
--
-- set_profile_hidden(hidden) is an admin's, about her own account: a member,
-- a banned admin and the host (who must stay reachable) are refused, a change
-- is written to the Protokoll. Hidden reads like an unfinished profile to
-- every other member and admin (member_visible): off the map, no sheet, no
-- rows through the gate, nobody can ask her to connect. What already exists
-- stays: her conversation with a connected member works both ways, pending
-- requests stay in both inboxes. She still sees everybody, but asks nobody to
-- connect while hidden. The Orga functions show her with `hidden`; her export
-- carries it. Showing her again brings everything back. The seed's host steps
-- aside for the length of the transaction (one host at most).

begin;
select plan(45);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('HIDDEN', 'hidden admin tests', 20);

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
  values ('4d4d4d4d-0000-4000-8000-000000000001', 'Versteckwochenende', '2026-06-05', '2026-06-07', 'Harz');

create or replace function tests.member(p_name text)
returns uuid language plpgsql as $$
declare v_id uuid;
begin
  v_id := tests.signup(lower(p_name) || '-' || gen_random_uuid() || '@example.com',
                       jsonb_build_object('name', p_name, 'invite_code', 'HIDDEN'));
  update public.profiles
     set birth_date = '1985-06-15', city = 'Leipzig', lat = 51.3397, lng = 12.3731, genres = array['lyrik']
   where id = v_id;
  insert into public.profile_weekends (profile_id, weekend_id)
    values (v_id, '4d4d4d4d-0000-4000-8000-000000000001');
  insert into public.books (profile_id, kind, position, title) values (v_id, 'top', 1, 'Emma');
  update public.profiles set completed_at = now() where id = v_id;
  return v_id;
end;
$$;

select tests.member('Fabi')  as fabi_id \gset
select tests.member('Mia')   as mia_id \gset
select tests.member('Lea')   as lea_id \gset
select tests.member('Paula') as paula_id \gset
select tests.member('Hanna') as hanna_id \gset
select tests.member('Bea')   as bea_id \gset

-- Fabi is an admin, Hanna the host, Bea a banned admin; made server-side, as the README does it.
update public.accounts set role = 'admin' where id in (:'fabi_id', :'hanna_id', :'bea_id');
update public.accounts set is_host = false where is_host;
update public.accounts set is_host = true where id = :'hanna_id';
update public.accounts set banned_at = now() where id = :'bea_id';

-- Fabi and Lea are connected (their conversation opens with it); Paula asked Fabi, still pending.
insert into public.connections (requester_id, addressee_id, status, responded_at)
  values (:'fabi_id', :'lea_id', 'accepted', now());
select id as conversation_id from public.conversations
 where :'fabi_id' in (member_a, member_b) and :'lea_id' in (member_a, member_b) \gset
insert into public.connections (requester_id, addressee_id) values (:'paula_id', :'fabi_id');

-- ------------------------------------------------------------ who may hide

select is((select hidden from public.accounts where id = :'fabi_id'), false, 'an account is visible by default');

select tests.act_as(:'mia_id');
select throws_ok($$ select public.set_profile_hidden(true) $$, 'admin_only', 'a member cannot hide herself');
select is((select count(*)::int from public.map_members() where id = :'fabi_id'), 1,
  'a member sees the admin on the map while he is visible');
select throws_ok(format('update public.accounts set hidden = true where id = %L', :'mia_id'),
  '42501', NULL, 'nobody writes the flag directly');

reset role;
select tests.act_as(:'hanna_id');
select throws_ok($$ select public.set_profile_hidden(true) $$, 'host_cannot_hide',
  'the host cannot hide: she must stay reachable');
select is(public.set_profile_hidden(false), false, 'showing herself is a no-op the host may do');

reset role;
select tests.act_as(:'bea_id');
select throws_ok($$ select public.set_profile_hidden(true) $$, 'admin_only', 'a banned admin is refused');

reset role;
select tests.act_as(:'fabi_id');
select throws_ok($$ select public.set_profile_hidden(null) $$, 'profile_hidden_required', 'a null is refused');
select throws_ok(format('update public.accounts set hidden = true where id = %L', :'fabi_id'),
  '42501', NULL, 'not even the admin writes the flag directly');
select is(public.set_profile_hidden(true), true, 'an admin hides himself');
select is((select hidden from public.accounts where id = auth.uid()), true, 'the flag is stored');
select is(public.set_profile_hidden(true), true, 'hiding again changes nothing');

reset role;
-- Server-side from here, as the README changes roles: no request claims.
select set_config('request.jwt.claims', '', true);
select is((select count(*)::int from public.admin_log where actor_id = :'fabi_id' and action = 'profile_hidden'
             and target_id = :'fabi_id' and target_label = 'Fabi'), 1,
  'one Protokoll line, about himself, however often he asks');
select is((select count(*)::int from public.admin_log where actor_id = :'hanna_id'), 0,
  'the host''s no-op wrote none');

select throws_ok(format('update public.accounts set role = ''member'' where id = %L', :'fabi_id'),
  '23514', NULL, 'a hidden admin is not demoted before he is shown again');
select throws_ok(format('update public.accounts set is_host = true where id = %L', :'fabi_id'),
  '23514', NULL, 'nor made the host');

-- ------------------------------------------------------ what members see

select tests.act_as(:'mia_id');
select is((select count(*)::int from public.map_members() where id = :'fabi_id'), 0,
  'a hidden admin is not on a member''s map');
select is((select count(*)::int from public.member_profile(:'fabi_id')), 0, 'his sheet does not open');
select is(public.member_visible(:'fabi_id'), false, 'member_visible says no');
select is((select count(*)::int from public.profiles where id = :'fabi_id'), 0, 'his row is behind the gate');
select is((select count(*)::int from public.books where profile_id = :'fabi_id'), 0, 'so are his books');
select throws_ok(format('select public.request_connection(%L)', :'fabi_id'), 'connection_member_unavailable',
  'nobody can ask him to connect, as for a member who is not there');
select is((select state from public.connection_state(:'fabi_id')), 'none', 'Mia has nothing with him');
select is((select count(*)::int from public.map_members() where is_me), 1, 'Mia still sees herself');

reset role;
select tests.act_as(:'lea_id');
select is((select count(*)::int from jsonb_array_elements(public.inbox() -> 'conversations') e
            where e ->> 'member_id' = :'fabi_id' and e ->> 'name' = 'Fabi'), 1,
  'a connected member keeps their conversation in her inbox, with his name');
select is(public.conversation_party(:'conversation_id'), true, 'and may read it');
select lives_ok(format('select public.send_message(%L, %L, %L)', :'conversation_id', 'Hallo Fabi',
                       gen_random_uuid()),
  'and write into it');
select is((select state from public.connection_state(:'fabi_id')), 'connected', 'they stay connected');
select is((select count(*)::int from public.member_profile(:'fabi_id')), 0,
  'but his sheet does not open from the chat either');

reset role;
select tests.act_as(:'paula_id');
select is((select count(*)::int from jsonb_array_elements(public.inbox() -> 'outgoing') e
            where e ->> 'member_id' = :'fabi_id'), 1, 'a request made before he hid stays where it was');

reset role;
select tests.act_as(:'hanna_id');
select is((select count(*)::int from public.map_members() where id = :'fabi_id'), 0,
  'another admin''s map is a member''s map: he is not on it');

-- ------------------------------------------------------- what he sees

reset role;
select tests.act_as(:'fabi_id');
select is((select count(*)::int from public.map_members() where id in (:'mia_id', :'lea_id', :'paula_id')), 3,
  'he still sees the members on his map');
select is((select count(*)::int from public.map_members() where is_me and id = auth.uid()), 1,
  'and himself');
select is((select count(*)::int from public.member_profile(:'mia_id')), 1, 'he opens a member''s sheet');
select throws_ok(format('select public.request_connection(%L)', :'mia_id'), 'connection_requester_hidden',
  'he asks nobody to connect while hidden');
select is((select count(*)::int from jsonb_array_elements(public.inbox() -> 'conversations') e
            where e ->> 'member_id' = :'lea_id'), 1, 'his conversation with Lea is in his inbox');
select is((select count(*)::int from jsonb_array_elements(public.inbox() -> 'incoming') e
            where e ->> 'member_id' = :'paula_id'), 1, 'so is Paula''s request, which he may answer');
select is(public.export_my_data() -> 'account' -> 'hidden', 'true'::jsonb, 'his export carries the flag');

-- -------------------------------------------------------------- the Orga

reset role;
select tests.act_as(:'hanna_id');
select is((select hidden from public.admin_members(null, 'admin') where id = :'fabi_id'), true,
  'the Orga list shows him, marked hidden');
select is(public.admin_member(:'fabi_id') -> 'hidden', 'true'::jsonb, 'so does his member page');
select is((select hidden from public.admin_members(null, 'all') where id = :'mia_id'), false,
  'a member is never hidden');

-- ----------------------------------------------------------- shown again

reset role;
select tests.act_as(:'fabi_id');
select is(public.set_profile_hidden(false), false, 'he shows himself again');

reset role;
select tests.act_as(:'mia_id');
select is((select count(*)::int from public.map_members() where id = :'fabi_id'), 1,
  'and is back on the map');
select lives_ok(format('select public.request_connection(%L)', :'fabi_id'), 'and may be asked to connect again');

reset role;
select is((select array_agg(action order by id) from public.admin_log where actor_id = :'fabi_id'),
  array['profile_hidden', 'profile_shown'], 'both changes are in the Protokoll');

select * from finish();
rollback;
