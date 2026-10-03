-- Completing a profile, and keeping it complete (#5, #8):
--   supabase test db
--
-- complete_profile() is the only way `completed_at` is set: it says which
-- required field is missing, one by one, and stamps the profile once nothing
-- is. set_weekends replaces a selection atomically and only from the active
-- catalogue. A complete profile cannot be edited below the minimum.

begin;
select plan(31);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('DONE', 'completion tests', 10);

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

select tests.signup('ida@example.com', '{"invite_code":"DONE"}'::jsonb) as ida_id \gset

insert into public.weekends (id, title, starts_on, ends_on, location, is_active) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'Frühling', '2026-04-10', '2026-04-12', 'Eifel', true),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'Sommer',   '2026-07-10', '2026-07-12', 'Harz',  true),
  ('aaaaaaaa-0000-4000-8000-000000000003', 'Damals',   '2024-07-10', '2024-07-12', 'Rhön',  false);

-- Acting as a member: her claims, the API's role. `reset role` steps back out.
create or replace function tests.act_as(p_id uuid)
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
  set local role authenticated;
end;
$$;

-- ------------------------------------------------------- nothing there yet

select tests.act_as(:'ida_id');

select throws_ok(
  $$ select public.complete_profile() $$,
  'profile_incomplete: name, birth_date, city, genres, weekends, top_books',
  'a fresh profile is refused, with everything it lacks named');

-- ------------------------------------------------------------- set_weekends

select lives_ok(
  $$ select public.set_weekends(array['aaaaaaaa-0000-4000-8000-000000000001',
                                      'aaaaaaaa-0000-4000-8000-000000000002',
                                      'aaaaaaaa-0000-4000-8000-000000000002']::uuid[]) $$,
  'a member picks two weekends (a double tap included)');
select results_eq(
  $$ select weekend_id::text from public.profile_weekends where profile_id = auth.uid() order by 1 $$,
  $$ values ('aaaaaaaa-0000-4000-8000-000000000001'), ('aaaaaaaa-0000-4000-8000-000000000002') $$,
  'both are hers, once each');

select lives_ok(
  $$ select public.set_weekends(array['aaaaaaaa-0000-4000-8000-000000000002']::uuid[]) $$,
  'changing her mind');
select results_eq(
  $$ select weekend_id::text from public.profile_weekends where profile_id = auth.uid() $$,
  $$ values ('aaaaaaaa-0000-4000-8000-000000000002') $$,
  'leaves exactly the new selection');

select throws_ok(
  $$ select public.set_weekends(array['aaaaaaaa-0000-4000-8000-000000000001',
                                      'aaaaaaaa-0000-4000-8000-000000000003']::uuid[]) $$,
  'weekend_unavailable', 'a retired weekend cannot be picked');
select throws_ok(
  $$ select public.set_weekends(array[gen_random_uuid()]) $$,
  'weekend_unavailable', 'nor one that does not exist');
select results_eq(
  $$ select weekend_id::text from public.profile_weekends where profile_id = auth.uid() $$,
  $$ values ('aaaaaaaa-0000-4000-8000-000000000002') $$,
  'a refused selection changes nothing');

select lives_ok($$ select public.set_weekends('{}') $$,
  'before her profile is complete she may clear it');
select is((select count(*)::int from public.profile_weekends where profile_id = auth.uid()), 0,
  'and it is cleared');

-- A link to a weekend that was retired after she picked it.
reset role;
insert into public.profile_weekends (profile_id, weekend_id)
  values (:'ida_id', 'aaaaaaaa-0000-4000-8000-000000000003');
select tests.act_as(:'ida_id');

select public.set_weekends(array['aaaaaaaa-0000-4000-8000-000000000001']::uuid[]);
select results_eq(
  $$ select weekend_id::text from public.profile_weekends where profile_id = auth.uid() order by 1 $$,
  $$ values ('aaaaaaaa-0000-4000-8000-000000000001'), ('aaaaaaaa-0000-4000-8000-000000000003') $$,
  'a retired weekend she already had stays: the picker never offered it to remove');

-- ----------------------------------------------- each missing field, one by one

-- Everything but the name; then each field in turn is the only one missing.
update public.profiles
  set birth_date = '1990-06-15', city = 'Leipzig', lat = 51.3397, lng = 12.3731, genres = array['lyrik']
  where id = auth.uid();
select public.set_books('top', '[{"title":"Die Blechtrommel"}]');

select throws_ok($$ select public.complete_profile() $$,
  'profile_incomplete: name', 'a missing name is named');

update public.profiles set name = 'Ida', birth_date = null where id = auth.uid();
select throws_ok($$ select public.complete_profile() $$,
  'profile_incomplete: birth_date', 'a missing date of birth is named');

update public.profiles set birth_date = '1990-06-15', city = null, lat = null, lng = null where id = auth.uid();
select throws_ok($$ select public.complete_profile() $$,
  'profile_incomplete: city', 'a missing city is named');

update public.profiles set city = 'Leipzig', lat = 51.3397, lng = 12.3731, genres = null where id = auth.uid();
select throws_ok($$ select public.complete_profile() $$,
  'profile_incomplete: genres', 'missing genres are named');

-- "andere" without her own wording cannot even be stored (profile_fields_test),
-- so it never reaches completion; the key exists for completeness of the list.
update public.profiles set genres = array['andere'], genre_other = 'Comics' where id = auth.uid();
reset role;
delete from public.profile_weekends where profile_id = :'ida_id';
select tests.act_as(:'ida_id');
select throws_ok($$ select public.complete_profile() $$,
  'profile_incomplete: weekends', 'no weekend is named');

select public.set_weekends(array['aaaaaaaa-0000-4000-8000-000000000001']::uuid[]);
select public.set_books('top', '[]');
select throws_ok($$ select public.complete_profile() $$,
  'profile_incomplete: top_books', 'no favourite book is named');

-- ------------------------------------------------------------------ complete

select public.set_books('top', '[{"title":"Die Blechtrommel"}]');

select isnt(public.complete_profile(), null, 'with everything there, the profile completes');
select isnt((select completed_at from public.profiles where id = auth.uid()), null,
  'and says so');
select is(public.complete_profile(), (select completed_at from public.profiles where id = auth.uid()),
  'finishing again keeps the moment it was first finished');

-- ------------------------------------------------- a complete profile stays so

select throws_ok($$ select public.set_weekends('{}') $$,
  'weekends_required', 'a complete profile cannot clear its weekends');
select lives_ok(
  $$ select public.set_weekends(array['aaaaaaaa-0000-4000-8000-000000000002']::uuid[]) $$,
  'but can swap them');

select throws_ok($$ update public.profiles set name = '  ' where id = auth.uid() $$,
  'profile_field_required', 'nor blank its name');
select throws_ok($$ update public.profiles set birth_date = null where id = auth.uid() $$,
  'profile_field_required', 'nor drop its birth year');
select throws_ok($$ update public.profiles set city = null, lat = null, lng = null where id = auth.uid() $$,
  'profile_field_required', 'nor its city');
select throws_ok($$ update public.profiles set genres = null where id = auth.uid() $$,
  'profile_field_required', 'nor its genres');
select throws_ok($$ update public.profiles set genres = '{}' where id = auth.uid() $$,
  '23514', null, 'and an empty list is no way around it');
select lives_ok($$ update public.profiles set bio = null, avatar_path = null where id = auth.uid() $$,
  'the optional fields stay optional');

-- Straight at the table, past set_weekends: refused at commit, brought forward here.
-- The retired weekend is hers too, so it goes first.
set constraints all immediate;
select throws_ok(
  $$ delete from public.profile_weekends where profile_id = auth.uid() $$,
  'weekends_required', 'deleting the last weekend link directly is refused too');
set constraints all deferred;

-- The organizer deleting a weekend outright is not the member's doing.
reset role;
set constraints all immediate;
delete from public.profile_weekends
  where profile_id = :'ida_id' and weekend_id = 'aaaaaaaa-0000-4000-8000-000000000003';
select lives_ok(
  $$ delete from public.weekends where id = 'aaaaaaaa-0000-4000-8000-000000000002' $$,
  'a weekend deleted outright takes its links along, even a complete member''s last');
set constraints all deferred;

-- ---------------------------------------------------------------- as a visitor

select set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
set local role anon;
select throws_ok($$ select public.complete_profile() $$,
  '42501', null, 'a visitor completes nothing');

reset role;
select * from finish();
rollback;
