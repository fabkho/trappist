-- Lese-Format, Haustiere, SuB-Höhe: three optional profile fields (test round 8):
--   supabase test db
--
-- The keys and limits the columns hold (a check, so every writer is held to it), the range that must follow
-- the exact number, who reads them (other members through member_profile() behind the profile gate, the Orga
-- through admin_member()), and that the export carries them.

begin;
select plan(31);

create schema if not exists tests;

insert into public.invite_codes (code, label, max_uses) values ('R8FIELDS', 'r8 fields tests', 10);

create or replace function tests.signup(p_email text, p_name text)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          p_email, jsonb_build_object('terms_accepted', true, 'invite_code', 'R8FIELDS', 'name', p_name),
          now(), now(), now());
  return v_id;
end;
$$;

create or replace function tests.complete(p_id uuid)
returns void language plpgsql as $$
begin
  update public.profiles
     set birth_date = '1988-05-05', city = 'Kassel', lat = 51.31, lng = 9.48, genres = array['lyrik']
   where id = p_id;
  insert into public.books (profile_id, kind, position, title) values (p_id, 'top', 1, 'Emma');
  update public.profiles set completed_at = now() where id = p_id;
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

select tests.signup('r8f-lena@example.com', 'Lena') as lena_id \gset
select tests.signup('r8f-mia@example.com', 'Mia') as mia_id \gset
select tests.signup('r8f-ida@example.com', 'Ida') as ida_id \gset
select tests.signup('r8f-nina@example.com', 'Nina') as nina_id \gset
select tests.complete(:'lena_id');
select tests.complete(:'mia_id');
-- Ida stays in the wizard.
update public.accounts set role = 'admin' where id = :'nina_id';

-- ------------------------------------------------------------------ Lese-Format

select tests.act_as(:'lena_id');

select lives_ok($$ update public.profiles set reading_formats = array['print', 'audio'] where id = auth.uid() $$,
  'Print and Hörbuch are fine');
select throws_ok($$ update public.profiles set reading_formats = array['print', 'comic'] where id = auth.uid() $$,
  '23514', null, 'a format that is not offered is refused');
select throws_ok($$ update public.profiles set reading_formats = array['print', 'print'] where id = auth.uid() $$,
  '23514', null, 'a format twice is refused');
select lives_ok($$ update public.profiles set reading_formats = array['print', 'ebook', 'audio'] where id = auth.uid() $$,
  'all three together are fine');

-- ------------------------------------------------------------------- Haustiere

select lives_ok($$ update public.profiles set pets = array['cat', 'rabbit'] where id = auth.uid() $$,
  'several animals are fine');
select throws_ok($$ update public.profiles set pets = array['cat', 'unicorn'] where id = auth.uid() $$,
  '23514', null, 'an animal that is not offered is refused');
select throws_ok($$ update public.profiles set pets = array['cat', 'cat'] where id = auth.uid() $$,
  '23514', null, 'an animal twice is refused');
select throws_ok($$ update public.profiles set pets = array['none', 'dog'] where id = auth.uid() $$,
  '23514', null, '„Keine“ stands alone');
select lives_ok($$ update public.profiles set pets = array['none'] where id = auth.uid() $$,
  '„Keine“ alone is an answer');

-- ------------------------------------------------------------------- SuB-Höhe

select lives_ok($$ update public.profiles set sub_range = '50_100' where id = auth.uid() $$,
  'a range alone is fine');
select throws_ok($$ update public.profiles set sub_range = '10_20' where id = auth.uid() $$,
  '23514', null, 'a range that is not offered is refused');
select lives_ok($$ update public.profiles set sub_range = '50_100', sub_count = 87 where id = auth.uid() $$,
  '87 sits in 50–100');
select throws_ok($$ update public.profiles set sub_range = '200plus', sub_count = 87 where id = auth.uid() $$,
  '23514', null, 'a number outside its range is refused');
select throws_ok($$ update public.profiles set sub_range = null, sub_count = 87 where id = auth.uid() $$,
  '23514', null, 'a number without its range is refused');
select throws_ok($$ update public.profiles set sub_range = 'lt20', sub_count = -1 where id = auth.uid() $$,
  '23514', null, 'a negative number is refused');
select throws_ok($$ update public.profiles set sub_range = '200plus', sub_count = 10000 where id = auth.uid() $$,
  '23514', null, 'a number of 10 000 is refused');
select lives_ok($$ update public.profiles set sub_range = 'lt20', sub_count = 19 where id = auth.uid() $$, '19 is under 20');
select lives_ok($$ update public.profiles set sub_range = '20_50', sub_count = 49 where id = auth.uid() $$, '49 is 20–50');
select lives_ok($$ update public.profiles set sub_range = '50_100', sub_count = 99 where id = auth.uid() $$, '99 is 50–100');
select lives_ok($$ update public.profiles set sub_range = '100_200', sub_count = 199 where id = auth.uid() $$, '199 is 100–200');
select lives_ok($$ update public.profiles set sub_range = '20_50', sub_count = 20 where id = auth.uid() $$, '20 is 20–50');
select lives_ok($$ update public.profiles set sub_range = '50_100', sub_count = 50 where id = auth.uid() $$, '50 is 50–100');
select lives_ok($$ update public.profiles set sub_range = '200plus', sub_count = 200 where id = auth.uid() $$, '200 is 200+');
update public.profiles set sub_range = '50_100', sub_count = 87, reading_formats = array['print', 'audio'],
  pets = array['cat', 'rabbit'] where id = auth.uid();

-- ------------------------------------------------------------------ who reads

reset role;
select tests.act_as(:'mia_id');
select is((select reading_formats from public.member_profile(:'lena_id')), array['print', 'audio'],
  'a member with a complete profile reads her Lese-Format');
select is((select pets from public.member_profile(:'lena_id')), array['cat', 'rabbit'], '… her Haustiere');
select is((select sub_range || ':' || sub_count from public.member_profile(:'lena_id')), '50_100:87', '… and her SuB-Höhe');
select is((select reading_formats from public.member_profile(:'mia_id')), '{}'::text[],
  'a member who told nothing reads as an empty list');

reset role;
select tests.act_as(:'ida_id');
select is((select count(*)::int from public.member_profile(:'lena_id')), 0,
  'a member whose own profile is unfinished reads nobody (the gate is as before)');

reset role;
select tests.act_as(:'nina_id');
select is((select admin_member -> 'pets' from public.admin_member(:'lena_id') as admin_member), '["cat", "rabbit"]'::jsonb,
  'the Orga reads them in admin_member()');

-- ---------------------------------------------------------------------- export

reset role;
select tests.act_as(:'lena_id');
select is((select public.export_my_data() -> 'profile' -> 'pets'), '["cat", "rabbit"]'::jsonb,
  'the export carries the Haustiere');
select is((select public.export_my_data() -> 'profile' ->> 'sub_count'), '87',
  '… and the SuB-Höhe');

select * from finish();
rollback;
