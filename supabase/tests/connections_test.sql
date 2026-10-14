-- Connect requests (#14):
--   supabase test db
--
-- Every way through request_connection(), respond_connection(),
-- withdraw_connection() and connection_state(), as real members: asking,
-- asking twice, asking herself, asking or being an unfinished member,
-- accepting, declining, the decline never shown to the member who asked, taking
-- a request back, asking again, the limit of twenty a day (and none of it for
-- an admin or the host), and that nobody but the two members of a pair can see
-- their row — and nobody can write one directly. Counts are of named rows only.

begin;
select plan(69);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('CONNECT', 'connection tests', 50);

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
  values ('dddddddd-0000-4000-8000-000000000001', 'Verbindungswochenende', '2026-05-01', '2026-05-03', 'Eifel');

-- A member with everything, completed as the database would.
create or replace function tests.member(p_name text, p_complete boolean default true)
returns uuid language plpgsql as $$
declare v_id uuid;
begin
  v_id := tests.signup(lower(p_name) || '-' || gen_random_uuid() || '@example.com',
                       jsonb_build_object('name', p_name, 'invite_code', 'CONNECT'));
  update public.profiles
     set birth_date = '1985-06-15', city = 'Leipzig', lat = 51.3397, lng = 12.3731, genres = array['lyrik']
   where id = v_id;
  insert into public.profile_weekends (profile_id, weekend_id)
    values (v_id, 'dddddddd-0000-4000-8000-000000000001');
  insert into public.books (profile_id, kind, position, title) values (v_id, 'top', 1, 'Emma');
  if p_complete then
    update public.profiles set completed_at = now() where id = v_id;
  end if;
  return v_id;
end;
$$;

select tests.member('Ana')  as ana_id \gset
select tests.member('Bea')  as bea_id \gset
select tests.member('Cleo') as cleo_id \gset
select tests.member('Dora') as dora_id \gset
select tests.member('Eva')  as eva_id \gset
select tests.member('Inge', false) as inge_id \gset
select tests.member('Rita') as rita_id \gset

-- Twenty-one members for Rita to ask, one more than a day allows.
create table tests.crowd (n integer primary key, id uuid not null);
insert into tests.crowd (n, id) select n, tests.member('Crowd' || n) from generate_series(1, 21) as n;
grant usage on schema tests to authenticated;
grant select on tests.crowd to authenticated;

-- ------------------------------------------------- nothing is written directly

select tests.act_as(:'ana_id');

select throws_ok(
  format($$ insert into public.connections (requester_id, addressee_id) values (%L, %L) $$, :'ana_id', :'bea_id'),
  '42501', null, 'a member cannot insert a connection herself');

reset role;
insert into public.connections (id, requester_id, addressee_id)
  values ('dddddddd-0000-4000-8000-0000000000aa', :'eva_id', :'ana_id');
select tests.act_as(:'ana_id');

select throws_ok(
  $$ update public.connections set status = 'accepted' where id = 'dddddddd-0000-4000-8000-0000000000aa' $$,
  '42501', null, 'nor accept one by updating it');
select throws_ok(
  $$ delete from public.connections where id = 'dddddddd-0000-4000-8000-0000000000aa' $$,
  '42501', null, 'nor delete one');
select throws_ok(
  $$ select status from public.connections where id = 'dddddddd-0000-4000-8000-0000000000aa' $$,
  '42501', null, 'nor read a status raw, even of her own: a decline would show there');
select is(
  (select count(*)::int from public.connections where id = 'dddddddd-0000-4000-8000-0000000000aa'), 1,
  'though she sees that the row between her and Eva exists');
select throws_ok($$ select * from public.connection_request_log $$, '42501', null,
  'and nobody reads the request log');
select ok(not has_function_privilege('anon', 'public.request_connection(uuid)', 'execute'),
  'a visitor cannot ask anybody');

reset role;
delete from public.connections where id = 'dddddddd-0000-4000-8000-0000000000aa';

-- ------------------------------------------------------------------ asking

select tests.act_as(:'ana_id');

select is((select state from public.connection_state(:'bea_id')), 'none', 'before anything, Ana and Bea: none');
select is((select connection_id from public.connection_state(:'bea_id')), null, 'with no id');
select public.request_connection(:'bea_id') as ab_id \gset
select is((select row(state, connection_id)::text from public.connection_state(:'bea_id')),
  row('requested', :'ab_id'::uuid)::text, 'Ana asks Bea: to Ana it is requested, with the id to withdraw');

select throws_ok(format('select public.request_connection(%L)', :'bea_id'),
  'connection_already_requested', 'asking twice is refused');
select throws_ok(format('select public.request_connection(%L)', :'ana_id'),
  'connection_self', 'nobody asks herself');
select throws_ok(format('select public.request_connection(%L)', :'inge_id'),
  'connection_member_unavailable', 'nor a member who has not finished her profile');
select throws_ok(format('select public.request_connection(%L)', gen_random_uuid()),
  'connection_member_unavailable', 'which reads the same as somebody who does not exist');
select throws_ok(format('select public.respond_connection(%L, true)', :'ab_id'),
  'connection_not_found', 'the member who asked cannot answer her own request');

reset role;
select tests.act_as(:'bea_id');
select is((select row(state, connection_id)::text from public.connection_state(:'ana_id')),
  row('incoming', :'ab_id'::uuid)::text, 'to Bea it is incoming, with the id to answer');
select throws_ok(format('select public.request_connection(%L)', :'ana_id'),
  'connection_incoming_pending', 'Bea asking back is refused: there is a request to answer');
select throws_ok(format('select public.withdraw_connection(%L)', :'ab_id'),
  'connection_not_found', 'and she cannot withdraw a request she did not make');

reset role;
select tests.act_as(:'inge_id');
select throws_ok(format('select public.request_connection(%L)', :'ana_id'),
  'connection_profile_incomplete', 'a member who has not finished cannot ask anybody');

-- ------------------------------------------------------------- third parties

reset role;
select tests.act_as(:'cleo_id');
select is((select count(*)::int from public.connections where id = :'ab_id'), 0,
  'a third member does not see the row between Ana and Bea');
select is((select count(*)::int from public.connections
            where requester_id in (:'ana_id', :'bea_id') or addressee_id in (:'ana_id', :'bea_id')), 0,
  'nor any row of theirs');
select is((select state from public.connection_state(:'ana_id')), 'none',
  'and connection_state() only ever speaks of her own pairs');
select throws_ok(format('select public.respond_connection(%L, true)', :'ab_id'),
  'connection_not_found', 'she cannot answer it');
select throws_ok(format('select public.withdraw_connection(%L)', :'ab_id'),
  'connection_not_found', 'nor withdraw it');

reset role;
select tests.act_as(:'ana_id');
select is((select count(*)::int from public.connections where id = :'ab_id'), 1, 'Ana sees the row');
reset role;
select tests.act_as(:'bea_id');
select is((select count(*)::int from public.connections where id = :'ab_id'), 1, 'so does Bea');

-- --------------------------------------------------------------- accepting

select is(public.respond_connection(:'ab_id', true), 'connected', 'Bea accepts');
select is((select row(state, connection_id)::text from public.connection_state(:'ana_id')),
  row('connected', :'ab_id'::uuid)::text, 'to Bea they are connected, the id M3''s conversation hangs off');
select throws_ok(format('select public.respond_connection(%L, false)', :'ab_id'),
  'connection_not_pending', 'an answered request cannot be answered again');

reset role;
select tests.act_as(:'ana_id');
select is((select state from public.connection_state(:'bea_id')), 'connected', 'to Ana too');
select throws_ok(format('select public.request_connection(%L)', :'bea_id'),
  'connection_already_connected', 'asking a connected member again is refused');
select throws_ok(format('select public.withdraw_connection(%L)', :'ab_id'),
  'connection_not_pending', 'and a connection is not withdrawn like a request');

-- ------------------------------------------------- declining, never revealed

reset role;
select tests.act_as(:'cleo_id');
select public.request_connection(:'dora_id') as cd_id \gset

reset role;
select tests.act_as(:'dora_id');
select is(public.respond_connection(:'cd_id', false), 'none', 'Dora declines Cleo');
select is((select row(state, connection_id)::text from public.connection_state(:'cleo_id')),
  row('none', null::uuid)::text, 'to Dora it is none, and no id to go with it');

reset role;
select tests.act_as(:'cleo_id');
select is((select row(state, connection_id)::text from public.connection_state(:'dora_id')),
  row('requested', :'cd_id'::uuid)::text, 'to Cleo it is still requested, exactly as before');
select throws_ok(format('select public.request_connection(%L)', :'dora_id'),
  'connection_already_requested', 'asking again is refused as for any request still waiting');
select is((select count(*)::int from public.connections where id = :'cd_id'), 1,
  'and the row reads as it did while it was waiting');
select lives_ok(format('select public.withdraw_connection(%L)', :'cd_id'),
  'she can withdraw it, like a request still waiting');
select is((select state from public.connection_state(:'dora_id')), 'none', 'after which it is none to her');
select is((select count(*)::int from public.connections where id = :'cd_id'), 0,
  'and the row is gone for her, as a withdrawn request is');
select throws_ok(format('select public.withdraw_connection(%L)', :'cd_id'),
  'connection_not_found', 'withdrawing it twice finds nothing, as with a deleted one');

select public.request_connection(:'dora_id') as cd2_id \gset
select is((select row(state, connection_id)::text from public.connection_state(:'dora_id')),
  row('requested', :'cd2_id'::uuid)::text, 'asking again seems to work: requested');
select isnt(:'cd2_id'::uuid, :'cd_id'::uuid, 'under a new id, as a fresh request would have');

reset role;
select tests.act_as(:'dora_id');
select is((select state from public.connection_state(:'cleo_id')), 'none',
  'but it reaches nobody: Dora is not asked twice');

-- The one who declined may ask herself later: a fresh request in her direction.
select public.request_connection(:'cleo_id') as dc_id \gset
select is((select row(state, connection_id)::text from public.connection_state(:'cleo_id')),
  row('requested', :'dc_id'::uuid)::text, 'Dora asks Cleo after all: to Dora it is requested');

reset role;
select tests.act_as(:'cleo_id');
select is((select row(state, connection_id)::text from public.connection_state(:'dora_id')),
  row('incoming', :'dc_id'::uuid)::text, 'and to Cleo it is incoming');
select is(public.respond_connection(:'dc_id', true), 'connected', 'Cleo accepts');

reset role;
select tests.act_as(:'dora_id');
select is((select state from public.connection_state(:'cleo_id')), 'connected', 'they are connected');

-- --------------------------------------------------------------- withdrawing

reset role;
select tests.act_as(:'ana_id');
select public.request_connection(:'eva_id') as ae_id \gset
select lives_ok(format('select public.withdraw_connection(%L)', :'ae_id'), 'Ana withdraws her request to Eva');
select is((select row(state, connection_id)::text from public.connection_state(:'eva_id')),
  row('none', null::uuid)::text, 'to Ana it is none');
select throws_ok(format('select public.withdraw_connection(%L)', :'ae_id'),
  'connection_not_found', 'it is gone: withdrawing again finds nothing');

reset role;
select tests.act_as(:'eva_id');
select is((select state from public.connection_state(:'ana_id')), 'none', 'to Eva it is none too');
select is((select count(*)::int from public.connections where id = :'ae_id'), 0, 'and there is no row left');
select throws_ok(format('select public.respond_connection(%L, true)', :'ae_id'),
  'connection_not_found', 'a withdrawn request cannot be accepted');

reset role;
select tests.act_as(:'ana_id');
select public.request_connection(:'eva_id') as ae2_id \gset
select is((select state from public.connection_state(:'eva_id')), 'requested',
  'after withdrawing (unlike after a decline) she may ask again for real');
reset role;
select tests.act_as(:'eva_id');
select is((select row(state, connection_id)::text from public.connection_state(:'ana_id')),
  row('incoming', :'ae2_id'::uuid)::text, 'and Eva is asked');

-- ---------------------------------------------------------- twenty a day

reset role;
select tests.act_as(:'rita_id');

select is((select count(public.request_connection(id))::int from tests.crowd where n <= 20), 20,
  'Rita asks twenty members in a day');
select throws_ok(format('select public.request_connection(%L)', (select id from tests.crowd where n = 21)),
  'connection_rate_limited', 'the twenty-first is refused');
select lives_ok(format('select public.withdraw_connection(%L)',
    (select connection_id from public.connection_state((select id from tests.crowd where n = 1)))),
  'withdrawing one of them');
select throws_ok(format('select public.request_connection(%L)', (select id from tests.crowd where n = 21)),
  'connection_rate_limited', 'does not buy another: what counts is what was sent');

reset role;
update public.connection_request_log set requested_at = now() - interval '25 hours' where requester_id = :'rita_id';
select tests.act_as(:'rita_id');
select isnt(public.request_connection((select id from tests.crowd where n = 21)), null,
  'once the day has passed, she may ask again');

-- ---------------------------------------- the Orga and the host are exempt

-- The daily limit is the members' spam brake. The Orga and the host, who greet
-- a whole weekend of new members at once, have none (r10-request-limit): both
-- ask twenty-one in one day here. A member with twenty behind her still is
-- refused, and nothing an exempt requester sends reaches the log.
reset role;
-- Server-side, as the README makes her: the guards refuse a role or host change
-- made with a token, and this transaction still carries one from act_as above.
select set_config('request.jwt.claims', '', true);
select tests.member('Greta') as greta_id \gset
select tests.member('Hanna') as hanna_id \gset
select tests.member('Mara')  as mara_id  \gset
select tests.member('Olga')  as olga_id  \gset
-- The seed's host steps aside (one host at most), and the host is always an
-- admin too (accounts_host_is_admin), so her exemption is the is_host half.
update public.accounts set is_host = false where is_host;
update public.accounts set role = 'admin' where id = :'greta_id';
update public.accounts set role = 'admin', is_host = true where id = :'hanna_id';

select tests.act_as(:'greta_id');

select is((select count(public.request_connection(id))::int from tests.crowd), 21,
  'the Orga asks twenty-one members in one day');

reset role;
select is((select count(*)::int from public.connection_request_log where requester_id = :'greta_id'), 0,
  'and none of them is written to the log: for her there is no day to count');
select tests.act_as((select id from tests.crowd where n = 21));
select is((select state from public.connection_state(:'greta_id')), 'incoming',
  'her twenty-first request is a real one, waiting for an answer');

reset role;
select tests.act_as(:'hanna_id');

select is((select count(public.request_connection(id))::int from tests.crowd), 21,
  'the host asks twenty-one members in one day');

reset role;
select is((select count(*)::int from public.connection_request_log where requester_id = :'hanna_id'), 0,
  'the host is not in the log either');

-- Rows she brought along — she was a member until this morning — do not hold her back.
reset role;
insert into public.connection_request_log (requester_id)
  select :'hanna_id' from generate_series(1, 25);
select tests.act_as(:'hanna_id');
select isnt(public.request_connection(:'olga_id'), null,
  'the host with twenty-five rows behind her is not held back by them');

-- A member, otherwise the same: the limit stands.
reset role;
insert into public.connection_request_log (requester_id)
  select :'mara_id' from generate_series(1, 20);
select tests.act_as(:'mara_id');
select throws_ok(format('select public.request_connection(%L)', :'olga_id'),
  'connection_rate_limited', 'a member with twenty sent today is still refused the twenty-first');
reset role;
select is((select count(*)::int from public.connection_request_log where requester_id = :'mara_id'), 20,
  'and a refusal writes nothing to the log');

reset role;
select * from finish();
rollback;
