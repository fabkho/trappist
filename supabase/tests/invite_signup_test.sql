-- Signup gating at the database boundary. These run against a local stack:
--   supabase test db
--
-- The rules under test are the ones a broken client must not be able to talk
-- its way past: no account without a live code and accepted consent, codes
-- cannot be over-used, members can neither read the code table nor promote
-- themselves, and what an account is allowed to do is out of every member's
-- reach — including its owner's.

begin;
select plan(41);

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
-- Confirmed unless a test says otherwise: an unconfirmed user is only half a
-- signup now, because the invite is consumed and the account made when the
-- address is proved, not when the code is asked for.
create or replace function tests.signup(p_email text, p_meta jsonb,
                                        p_confirmed boolean default true)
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

-- What a successful verifyOtp does to the row.
create or replace function tests.confirm(p_id uuid)
returns void language sql as $$
  update auth.users set email_confirmed_at = now() where id = p_id;
$$;

select lives_ok(
  $$ select tests.signup('ida@example.com', '{"name":"Ida","invite_code":"GOOD"}'::jsonb) $$,
  'signup succeeds with a live code');

select is(
  (select count(*)::int from public.profiles p
   join auth.users u on u.id = p.id where u.email = 'ida@example.com'),
  1, 'a profile row is created for the new user');

select is(
  (select count(*)::int from public.accounts a
   join auth.users u on u.id = a.id where u.email = 'ida@example.com'),
  1, 'an account row is created alongside it');

select isnt(
  (select terms_accepted_at from public.accounts a
   join auth.users u on u.id = a.id where u.email = 'ida@example.com'),
  null, 'the accepted consent is recorded on the account (spec 4.1 U3)');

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

-- ------------------------------------------- a signup nobody ever finishes

-- GoTrue creates the auth user when the first code is requested, so this is
-- what a mistyped address looks like until it is proved.
select tests.signup('ghost@example.com', '{"invite_code":"GOOD"}'::jsonb, false) as ghost_id \gset

select is((select uses from public.invite_codes where code = 'GOOD'), 1,
  'asking for a code consumes no invite use');
select is((select count(*)::int from public.profiles where id = :'ghost_id'), 0,
  'and leaves no profile behind');
select is((select count(*)::int from public.accounts where id = :'ghost_id'), 0,
  'and no account');

select lives_ok(format($$ select tests.confirm(%L) $$, :'ghost_id'),
  'proving the address finishes the signup');
select is((select uses from public.invite_codes where code = 'GOOD'), 2,
  'the invite is consumed then, not before');
select is((select count(*)::int from public.profiles where id = :'ghost_id'), 1,
  'and the profile appears');
select is((select count(*)::int from public.accounts where id = :'ghost_id'), 1,
  'and the account with it');

-- The last slot can go to somebody else while the mail sits unread, so the
-- judgement is made again at verify time and the member is told so.
update public.invite_codes set uses = 0 where code = 'LASTONE';
select tests.signup('late@example.com', '{"invite_code":"LASTONE"}'::jsonb, false) as late_id \gset
update public.invite_codes set uses = max_uses where code = 'LASTONE';

select throws_ok(format($$ select tests.confirm(%L) $$, :'late_id'),
  'invite_code_exhausted', 'a code used up in between refuses at verify, not at request');
select is((select count(*)::int from public.accounts where id = :'late_id'), 0,
  'and the late signup gets no account');

-- --------------------------------------------------------- abandoned signups

select tests.signup('stale@example.com', '{"invite_code":"GOOD"}'::jsonb, false) as stale_id \gset
update auth.users set created_at = now() - interval '2 days' where id = :'stale_id';

select public.purge_abandoned_signups();

select is((select count(*)::int from auth.users where id = :'stale_id'), 0,
  'an address never proved is swept up after a day');
select is((select count(*)::int from auth.users where id = :'late_id'), 1,
  'one from this hour is left alone');
select is((select count(*)::int from auth.users where email = 'ida@example.com'), 1,
  'and a member who proved her address is never touched');

-- ---------------------------------------------------------------- table shape

-- Every member reads every profile, so what decides what an account may do, and
-- how it got in, must not be sitting there.
select hasnt_column('public', 'profiles', 'role',
  'the role is not on the profile every member can read');
select hasnt_column('public', 'profiles', 'invite_code_id',
  'nor the invite the member came in on');
select hasnt_column('public', 'profiles', 'terms_accepted_at',
  'nor the record of her consent');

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

-- A new member has not been through the wizard, so the profile gate shows her
-- nobody else yet (profile_gate_test.sql has both sides of it).
select is((select count(*)::int from public.profiles where id <> auth.uid()), 0,
  'a member who has not finished her profile reads no other profile');

select is((select count(*)::int from public.accounts where id = auth.uid()), 1,
  'a member can read her own account');

select is((select count(*)::int from public.accounts where id <> auth.uid()), 0,
  'and nobody else''s');

-- No update policy matches a member, so this is a no-op rather than an error.
-- The role not moving is the assertion; the guard behind RLS is #33's test.
update public.accounts set role = 'admin' where id = auth.uid();
select is((select role from public.accounts where id = auth.uid()), 'member',
  'a member cannot promote themselves to admin');

-- Not filtered away but refused outright: the update grant names `role` alone,
-- so the columns a member must never touch fail on privilege.
select throws_ok(
  $$ update public.accounts set invite_code_id = null where id = auth.uid() $$,
  '42501', null, 'a member cannot rewrite the invite she came in on');

select throws_ok(
  $$ update public.accounts set terms_accepted_at = now() where id = auth.uid() $$,
  '42501', null, 'a member cannot rewrite the record of her consent');

-- Not "returns no rows" but "cannot reach the table at all": the grant is
-- revoked, so this fails on privilege before RLS is ever consulted.
select throws_ok(
  $$ select count(*) from public.invite_codes $$,
  '42501', 'permission denied for table invite_codes',
  'a member cannot read the invite code table');

select throws_ok(
  $$ select public.purge_abandoned_signups() $$,
  '42501', null, 'nor sweep up other people''s unfinished signups');

reset role;
select * from finish();
rollback;
