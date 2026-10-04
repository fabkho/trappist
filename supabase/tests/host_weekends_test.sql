-- The host needs no weekends (spec 4.2, 4.6):
--   supabase test db
--
-- The host (accounts.is_host) is at every weekend, so for her alone a weekend
-- is not required: profile_missing() does not name it, complete_profile()
-- completes her profile without one, and once complete she may clear her
-- selection (set_weekends) or delete her last link (the deferred constraint
-- trigger). A member who is not the host still cannot. The seed's host steps
-- aside for the length of the transaction (one host at most).

begin;
select plan(16);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('HOSTWE', 'host weekends tests', 10);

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

-- Everything but the weekends, so only they can be missing.
create or replace function tests.all_but_weekends(p_id uuid)
returns void language plpgsql as $$
begin
  update public.profiles
     set name = 'Gast', birth_date = '1980-03-01', city = 'Kassel', lat = 51.31, lng = 9.48,
         genres = array['lyrik']
   where id = p_id;
  insert into public.books (profile_id, kind, position, title) values (p_id, 'top', 1, 'Emma');
end;
$$;

insert into public.weekends (id, title, starts_on, ends_on, location) values
  ('5c5c5c5c-0000-4000-8000-000000000001', 'Hostwochenende', '2026-09-04', '2026-09-06', 'Eifel');

select tests.signup('host-weekends-host@example.com', '{"invite_code":"HOSTWE"}'::jsonb) as host_id \gset
select tests.signup('host-weekends-mia@example.com', '{"invite_code":"HOSTWE"}'::jsonb) as mia_id \gset
select tests.all_but_weekends(:'host_id');
select tests.all_but_weekends(:'mia_id');

-- Made host server-side, as the README does it.
update public.accounts set is_host = false where is_host;
update public.accounts set role = 'admin', is_host = true where id = :'host_id';

-- ----------------------------------------------------------- profile_missing

select is(public.profile_missing(:'host_id'), '{}'::text[],
  'the host lacks nothing without a weekend');
select is(public.profile_missing(:'mia_id'), array['weekends'],
  'a member without one still lacks her weekends');

-- ------------------------------------------------------------ complete_profile

select tests.act_as(:'mia_id');
select throws_ok($$ select public.complete_profile() $$,
  'profile_incomplete: weekends', 'a member cannot complete her profile without a weekend');

reset role;
select tests.act_as(:'host_id');
select lives_ok($$ select public.complete_profile() $$,
  'the host completes hers without one');
select isnt((select completed_at from public.profiles where id = auth.uid()), null,
  'and it is complete');

-- ----------------------------------------------------- set_weekends, deletes

select lives_ok($$ select public.set_weekends(array['5c5c5c5c-0000-4000-8000-000000000001']::uuid[]) $$,
  'the host may still pick a weekend');
select lives_ok($$ select public.set_weekends('{}') $$,
  'and clear her selection again once complete');
select is((select count(*)::int from public.profile_weekends where profile_id = auth.uid()), 0,
  'leaving none');

select lives_ok($$ select public.set_weekends(array['5c5c5c5c-0000-4000-8000-000000000001']::uuid[]) $$,
  'picked again');
-- Straight at the table: refused at commit for a member, brought forward here.
set constraints all immediate;
select lives_ok($$ delete from public.profile_weekends where profile_id = auth.uid() $$,
  'the host may delete her last link directly');
set constraints all deferred;
select is((select count(*)::int from public.profile_weekends where profile_id = auth.uid()), 0,
  'and it is gone');

-- The member, complete with one weekend, may not go below it.
reset role;
select tests.act_as(:'mia_id');
select lives_ok($$ select public.set_weekends(array['5c5c5c5c-0000-4000-8000-000000000001']::uuid[]) $$,
  'a member picks her weekend');
select lives_ok($$ select public.complete_profile() $$, 'and completes her profile');
select throws_ok($$ select public.set_weekends('{}') $$,
  'weekends_required', 'a member still cannot clear her weekends');
set constraints all immediate;
select throws_ok($$ delete from public.profile_weekends where profile_id = auth.uid() $$,
  'weekends_required', 'nor delete her last one');
set constraints all deferred;
select is((select count(*)::int from public.profile_weekends where profile_id = auth.uid()), 1,
  'which she keeps');

select * from finish();
rollback;
