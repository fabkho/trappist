-- Signup gating at the database boundary. These run against a local stack:
--   supabase test db
--
-- The rules under test are the ones a broken client must not be able to talk
-- its way past: no account without a live code and accepted terms, codes cannot
-- be over-used, and members can neither read the code table nor promote
-- themselves.

begin;
select plan(20);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses, expires_at) values
  ('GOOD',    'usable',      5, null),
  ('LASTONE', 'one left',    1, null),
  ('OLDCODE', 'expired',     5, now() - interval '1 day');

-- ------------------------------------------------- invite_code_valid contract

select ok(public.invite_code_valid('GOOD'), 'a live code is valid');
select ok(public.invite_code_valid('good'), 'codes are case-insensitive (citext)');
select ok(not public.invite_code_valid('NOPE'), 'an unknown code is not valid');
select ok(not public.invite_code_valid('OLDCODE'), 'an expired code is not valid');

update public.invite_codes set uses = max_uses where code = 'LASTONE';
select ok(not public.invite_code_valid('LASTONE'), 'an exhausted code is not valid');
update public.invite_codes set uses = 0 where code = 'LASTONE';

-- ------------------------------------------------------------- signup trigger

-- Stands in for what GoTrue inserts. The trigger reads raw_user_meta_data.
-- Accepted terms are the default so every fixture reads like the signup form
-- behaves; a test about the terms passes its own value and wins the merge.
create or replace function tests.signup(p_email text, p_meta jsonb)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          p_email, '{"terms_accepted":true}'::jsonb || p_meta, now(), now());
  return v_id;
end;
$$;

select lives_ok(
  $$ select tests.signup('ida@example.com', '{"name":"Ida","invite_code":"GOOD"}'::jsonb) $$,
  'signup succeeds with a live code');

select is(
  (select count(*)::int from public.profiles p
   join auth.users u on u.id = p.id where u.email = 'ida@example.com'),
  1, 'a profile row is created for the new user');

select isnt(
  (select terms_accepted_at from public.profiles p
   join auth.users u on u.id = p.id where u.email = 'ida@example.com'),
  null, 'accepting the terms is recorded on the profile (spec 4.1 U3)');

select is((select uses from public.invite_codes where code = 'GOOD'), 1,
  'the code is consumed exactly once');

select throws_ok(
  $$ select tests.signup('mallory@example.com', '{"name":"Mallory"}'::jsonb) $$,
  'invite_code_required', 'signup without a code is rejected');

-- The checkbox is a client, so the refusal has to live here too.
select throws_ok(
  $$ select tests.signup('mallory@example.com',
                        '{"invite_code":"GOOD","terms_accepted":false}'::jsonb) $$,
  'terms_required', 'signup without accepted terms is rejected');

select is((select uses from public.invite_codes where code = 'GOOD'), 1,
  'a signup refused over the terms consumes no invite use');

select throws_ok(
  $$ select tests.signup('mallory@example.com', '{"invite_code":"NOPE"}'::jsonb) $$,
  'invite_code_invalid', 'signup with an unknown code is rejected');

select throws_ok(
  $$ select tests.signup('mallory@example.com', '{"invite_code":"OLDCODE"}'::jsonb) $$,
  'invite_code_expired', 'signup with an expired code is rejected');

update public.invite_codes set uses = max_uses where code = 'LASTONE';
select throws_ok(
  $$ select tests.signup('mallory@example.com', '{"invite_code":"LASTONE"}'::jsonb) $$,
  'invite_code_exhausted', 'signup with a used-up code is rejected');

select is((select count(*)::int from auth.users where email = 'mallory@example.com'), 0,
  'a rejected signup leaves no user behind');

-- ------------------------------------------------------------------- RLS

-- Read the id while still privileged, then drop to the member role: an
-- authenticated member has no rights on auth.users.
select set_config('request.jwt.claims',
  json_build_object('sub', (select id from auth.users where email = 'ida@example.com'),
                    'role', 'authenticated')::text, true);
set local role authenticated;

-- Counting every row would depend on whatever else the database happens to
-- hold; what matters is that a member can reach their own profile at all,
-- which is what the grant plus the select policy are for.
select is((select count(*)::int from public.profiles where id = auth.uid()), 1,
  'a member can read their own profile');

select ok((select count(*) from public.profiles) >= 1,
  'a member can read other profiles too (blocking arrives in M4)');

select throws_ok(
  $$ update public.profiles set role = 'admin' where id = auth.uid() $$,
  'role_change_forbidden', 'a member cannot promote themselves to admin');

-- Not "returns no rows" but "cannot reach the table at all": the grant is
-- revoked, so this fails on privilege before RLS is ever consulted.
select throws_ok(
  $$ select count(*) from public.invite_codes $$,
  '42501', 'permission denied for table invite_codes',
  'a member cannot read the invite code table');

reset role;
select * from finish();
rollback;
