-- The Orga sees who is connected with whom (r10-orga-connections):
--   supabase test db
--
-- admin_members() counts accepted connections (connection_count) and filters `alone` / `single`;
-- admin_member() lists them (connections). Pending, declined and a banned side never count; members and
-- visitors are refused; the pair helper is not callable by anybody but the other Orga functions.
-- Counts are of named rows only (the seed's members are there too).

begin;
select plan(29);

create schema if not exists tests;

insert into public.invite_codes (code, label, max_uses) values ('ORGACONN', 'orga connection tests', 50);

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

insert into public.weekends (id, title, starts_on, ends_on, location, volume) values
  ('0c0c0c0c-0000-4000-8000-000000000001', '', '2026-05-01', '2026-05-03', 'Eifel', 9301),
  ('0c0c0c0c-0000-4000-8000-000000000002', '', '2026-06-01', '2026-06-03', 'Harz', 9302);

-- p_weekends: the volumes' weekend numbers 1 and/or 2.
create or replace function tests.member(p_name text, p_weekends integer[])
returns uuid language plpgsql as $$
declare v_id uuid; w integer;
begin
  v_id := tests.signup(lower(p_name) || '-' || gen_random_uuid() || '@example.com',
                       jsonb_build_object('name', p_name, 'invite_code', 'ORGACONN'));
  update public.profiles
     set birth_date = '1985-06-15', city = 'Leipzig', lat = 51.3397, lng = 12.3731, genres = array['lyrik']
   where id = v_id;
  foreach w in array p_weekends loop
    insert into public.profile_weekends (profile_id, weekend_id)
      values (v_id, ('0c0c0c0c-0000-4000-8000-00000000000' || w)::uuid);
  end loop;
  insert into public.books (profile_id, kind, position, title) values (v_id, 'top', 1, 'Emma');
  update public.profiles set completed_at = now() where id = v_id;
  return v_id;
end;
$$;

select tests.member('Ana',  array[1])   as ana_id  \gset
select tests.member('Bea',  array[1])   as bea_id  \gset
select tests.member('Cleo', array[2])   as cleo_id \gset
select tests.member('Dora', array[2])   as dora_id \gset
select tests.member('Eva',  array[1, 2]) as eva_id \gset
select tests.member('Fay',  array[1, 2]) as fay_id \gset
select tests.signup('orga-' || gen_random_uuid() || '@example.com', '{"invite_code":"ORGACONN"}'::jsonb) as orga_id \gset
update public.accounts set role = 'admin' where id = :'orga_id';

-- Ana–Bea (same Volume), Ana–Cleo (across), Fay–Cleo (Fay in both), Ana–Eva (Eva gets banned),
-- Bea–Dora pending, Dora–Eva declined.
insert into public.connections (requester_id, addressee_id, status, responded_at) values
  (:'ana_id', :'bea_id', 'accepted', '2026-10-01 10:00+00'),
  (:'cleo_id', :'ana_id', 'accepted', '2026-10-03 10:00+00'),
  (:'fay_id', :'cleo_id', 'accepted', '2026-10-02 10:00+00'),
  (:'ana_id', :'eva_id', 'accepted', '2026-10-04 10:00+00'),
  (:'dora_id', :'eva_id', 'declined', '2026-10-05 10:00+00');
insert into public.connections (requester_id, addressee_id) values (:'bea_id', :'dora_id');
update public.accounts set banned_at = now() where id = :'eva_id';

grant usage on schema tests to authenticated;

-- ------------------------------------------------------ members and visitors

select tests.act_as(:'ana_id');
select throws_ok($$ select * from public.admin_members(null, 'alone') $$, '42501', 'admin_only', 'a member cannot list the alone filter');
select throws_ok($$ select * from public.admin_members() $$, '42501', 'admin_only', 'nor the list');
select throws_ok(format($$ select public.admin_member(%L) $$, :'ana_id'), '42501', 'admin_only', 'nor read a member');
select throws_ok($$ select * from public.admin_connection_pairs() $$, '42501', null, 'nor call the pair helper');
reset role;
select ok(not has_function_privilege('anon', 'public.admin_members(text, text)', 'execute'), 'a visitor cannot list members');
select ok(not has_function_privilege('authenticated', 'public.admin_connection_pairs()', 'execute')
          and not has_function_privilege('anon', 'public.admin_connection_pairs()', 'execute'),
  'the pair helper is for the Orga functions only');

-- ----------------------------------------------------------------- the Orga

select tests.act_as(:'orga_id');

select is((select connection_count from public.admin_members(null, 'all') where id = :'ana_id'), 2,
  'Ana: Bea and Cleo (Eva is banned, her connection does not count)');
select is((select connection_count from public.admin_members(null, 'all') where id = :'bea_id'), 1,
  'Bea: Ana (the pending request to Dora does not count)');
select is((select connection_count from public.admin_members(null, 'all') where id = :'cleo_id'), 2, 'Cleo: Ana and Fay');
select is((select connection_count from public.admin_members(null, 'all') where id = :'dora_id'), 0,
  'Dora: none (pending and declined do not count)');
select is((select connection_count from public.admin_members(null, 'banned') where id = :'eva_id'), 0,
  'Eva (banned) has none that count');
select is((select connection_count from public.admin_members(null, 'all') where id = :'orga_id'), 0, 'the Orga account: zero');

select ok(exists (select 1 from public.admin_members(null, 'alone') where id = :'dora_id'), 'alone: Dora');
select ok(not exists (select 1 from public.admin_members(null, 'alone') where id in (:'ana_id', :'bea_id', :'cleo_id', :'fay_id', :'eva_id')),
  'alone: nobody with a connection, nor the banned');
select ok(not exists (select 1 from public.admin_members(null, 'alone') where id = :'orga_id'),
  'alone: not the account that never filled in a profile');
select ok((select bool_and(connection_count = 0 and completed and not banned) from public.admin_members(null, 'alone')),
  'alone: every row has none, a completed profile, not banned');
select ok(exists (select 1 from public.admin_members(null, 'single') where id = :'bea_id')
      and exists (select 1 from public.admin_members(null, 'single') where id = :'fay_id'), 'single: Bea and Fay');
select ok(not exists (select 1 from public.admin_members(null, 'single') where id in (:'ana_id', :'cleo_id', :'dora_id')),
  'single: not Ana, Cleo, Dora');
select is((select count(*)::int from public.admin_members('dora', 'alone')), 1, 'the search works inside a filter');
select throws_ok($$ select * from public.admin_members(null, 'allein') $$, '23514', 'admin_filter_invalid', 'an unknown filter is refused');

-- admin_member().connections
select is(jsonb_array_length(public.admin_member(:'ana_id') -> 'connections'), 2, 'Ana lists two connections');
select is(public.admin_member(:'ana_id') -> 'connections' -> 0 ->> 'id', :'cleo_id', 'newest first: Cleo (3 Oct) before Bea (1 Oct)');
select is((public.admin_member(:'ana_id') -> 'connections' -> 0 ->> 'since')::timestamptz, '2026-10-03 10:00+00'::timestamptz,
  'since is the day it was accepted');
select is(public.admin_member(:'ana_id') -> 'connections' -> 0 -> 'shared_volumes', '[]'::jsonb, 'Ana (Vol. 9301) and Cleo (9302): no shared Volume');
select is(public.admin_member(:'ana_id') -> 'connections' -> 1 -> 'shared_volumes', '[9301]'::jsonb, 'Ana and Bea: 9301');
select is(public.admin_member(:'cleo_id') -> 'connections' -> 1 -> 'volumes', '[9301, 9302]'::jsonb, 'the other side''s Volumes, ascending (Fay)');
select is(public.admin_member(:'fay_id') -> 'connections' -> 0 -> 'shared_volumes', '[9302]'::jsonb, 'Fay and Cleo share 9302');
select is(public.admin_member(:'dora_id') -> 'connections', '[]'::jsonb, 'Dora: an empty list');
select ok(not exists (select 1 from jsonb_object_keys(public.admin_member(:'ana_id') -> 'connections' -> 0) k
                       where k in ('status', 'message', 'messages', 'conversation_id', 'requester_id')),
  'a connection carries no status, no request side and nothing of the chat');

select * from finish();
rollback;
