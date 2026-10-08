-- The profile's choices, managed by the Orga (owner's test round 2):
--   supabase test db
--
-- profile_options holds genres, drinks and hobbies, seeded with the lists as
-- they were. Every member reads it, nobody writes it directly; admins add,
-- rename, order, retire and restore through the admin_* functions, each of
-- which refuses a member and writes the Protokoll. A retired option is no
-- longer offered (a member cannot newly pick it) but stays on the profiles
-- that have it, and matching keeps counting it. Keys never change and are
-- never given twice. Never absolute counts of members: the seed's are there too.

begin;
select plan(63);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('OPTIONS', 'options tests', 10);

create or replace function tests.signup(p_email text, p_name text)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          p_email, jsonb_build_object('terms_accepted', true, 'invite_code', 'OPTIONS', 'name', p_name),
          now(), now(), now());
  return v_id;
end;
$$;

create or replace function tests.complete(p_id uuid, p_genres text[])
returns void language plpgsql as $$
begin
  update public.profiles
     set birth_date = '1988-05-05', city = 'Kassel', lat = 51.31, lng = 9.48, genres = p_genres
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

create or replace function tests.as_server()
returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
end;
$$;

grant usage on schema tests to authenticated;

select tests.signup('opt-lena@example.com', 'Lena') as lena_id \gset
select tests.signup('opt-mia@example.com', 'Mia') as mia_id \gset
select tests.signup('opt-nina@example.com', 'Nina') as nina_id \gset
select tests.complete(:'lena_id', array['lyrik', 'klassiker']);
select tests.complete(:'mia_id', array['lyrik']);
update public.accounts set role = 'admin' where id = :'nina_id';

-- ------------------------------------------------------------------ the seed

select is((select count(*)::int from public.profile_options where kind = 'genre' and retired_at is null), 10,
  'ten genres offered, as before');
select is((select count(*)::int from public.profile_options where kind = 'drink' and retired_at is null), 4,
  'four drinks');
select is((select count(*)::int from public.profile_options where kind = 'hobby' and retired_at is null), 14,
  'fourteen hobbies');
select is((select label from public.profile_options where kind = 'genre' and key = 'krimi-thriller'),
  'Krimi & Thriller', 'the labels came along from the copy');
select is((select array_agg(key order by position) from public.profile_options where kind = 'drink'),
  array['kaffee', 'matcha', 'tee', 'red-bull'], 'in the order they had');
select ok(not exists (select 1 from public.profile_options where key = 'andere'),
  '"andere" is no option: always offered, last');

-- ------------------------------------------------------- who reads and writes

select tests.act_as(:'lena_id');
select ok((select count(*) from public.profile_options) >= 28, 'a member reads the options');
select throws_ok($$ insert into public.profile_options (kind, key, label, position) values ('genre', 'horror', 'Horror', 99) $$,
  '42501', null, 'a member cannot add one directly');
select throws_ok($$ update public.profile_options set label = 'Gedichte' where key = 'lyrik' $$,
  '42501', null, 'nor rename one');
select throws_ok($$ delete from public.profile_options where key = 'lyrik' $$,
  '42501', null, 'nor delete one');

create temporary table option_calls (call text) on commit drop;
grant select on option_calls to authenticated;
insert into option_calls values
  ('select * from public.admin_profile_options()'),
  ($$ select public.admin_add_profile_option('genre', 'Horror') $$),
  ($$ select public.admin_rename_profile_option(gen_random_uuid(), 'X') $$),
  ('select public.admin_move_profile_option(gen_random_uuid(), 1)'),
  ('select public.admin_retire_profile_option(gen_random_uuid())'),
  ('select public.admin_restore_profile_option(gen_random_uuid())');
select throws_ok(call, '42501', 'admin_only', 'a member is refused: ' || left(call, 60))
  from option_calls order by call;

select tests.as_server();
select ok(not exists (
  select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname like 'admin\_%profile\_option%'
     and has_function_privilege('anon', p.oid, 'execute')),
  'a visitor may call none of them');
select ok(not exists (
  select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('profile_option_keys_ok', 'profile_option_members', 'profile_option_slug',
                       'profile_option_label', 'profiles_options_known')
     and has_function_privilege('authenticated', p.oid, 'execute')),
  'the helpers are the database''s own');
select ok(not has_table_privilege('anon', 'public.profile_options', 'select'), 'a visitor reads none');

-- ------------------------------------------------------------------ adding

select tests.act_as(:'nina_id');
select public.admin_add_profile_option('genre', '  Märchen   &  Sagen ') as maerchen_id \gset
select is((select row(key, label)::text from public.profile_options where id = :'maerchen_id'),
  row('maerchen-sagen', 'Märchen & Sagen')::text, 'the key is made from the label; blanks are tidied');
select is((select position from public.profile_options where id = :'maerchen_id'),
  (select max(position) from public.profile_options where kind = 'genre'), 'a new one comes last');
select is((select action || ' ' || target_label || ' ' || (detail ->> 'kind') from public.admin_log_entries(1)),
  'option_added Märchen & Sagen genre', 'and is in the Protokoll');
select throws_ok($$ select public.admin_add_profile_option('genre', 'märchen & sagen') $$,
  '23505', 'option_label_taken', 'the same label twice is refused');
select throws_ok($$ select public.admin_add_profile_option('genre', 'Andere') $$,
  '23505', 'option_label_taken', '"Andere" is taken');
select throws_ok($$ select public.admin_add_profile_option('genre', '   ') $$,
  '23514', 'option_label_missing', 'a blank label is refused');
select throws_ok(format($$ select public.admin_add_profile_option('genre', %L) $$, repeat('x', 41)),
  '23514', 'option_label_too_long', 'at most 40 characters');
select throws_ok($$ select public.admin_add_profile_option('film', 'Arthouse') $$,
  '23514', 'option_kind_unknown', 'only genres, drinks and hobbies');
select lives_ok($$ select public.admin_add_profile_option('drink', 'Lyrik') $$,
  'a label of another kind is no clash');

-- -------------------------------------------------- a member picks a new one

select tests.act_as(:'lena_id');
select is((select label from public.profile_options where id = :'maerchen_id'), 'Märchen & Sagen',
  'a member sees the new option');
select lives_ok($$ update public.profiles set genres = array['lyrik', 'maerchen-sagen'] where id = auth.uid() $$,
  'and can pick it');
select throws_ok($$ update public.profiles set genres = array['lyrik', 'horror'] where id = auth.uid() $$,
  '23514', 'new row for relation "profiles" violates check constraint "profiles_genres_known"',
  'an unknown key is refused under the old constraint''s name');
select throws_ok($$ update public.profiles set drinks = array['absinth'] where id = auth.uid() $$,
  '23514', 'new row for relation "profiles" violates check constraint "profiles_drinks_known"', 'drinks too');
select throws_ok($$ update public.profiles set hobbies = array['segeln'] where id = auth.uid() $$,
  '23514', 'new row for relation "profiles" violates check constraint "profiles_hobbies_known"', 'and hobbies');
select lives_ok($$ update public.profiles set genres = array['lyrik', 'maerchen-sagen', 'andere'], genre_other = 'Briefromane' where id = auth.uid() $$,
  '"andere" with her own word works as before');

-- ------------------------------------------------------------------ renaming

select tests.act_as(:'nina_id');
select public.admin_rename_profile_option(:'maerchen_id', 'Märchen');
select is((select row(key, label)::text from public.profile_options where id = :'maerchen_id'),
  row('maerchen-sagen', 'Märchen')::text, 'renamed: the key stays');
select is((select action || ' ' || target_label || ' ' || (detail ->> 'from') from public.admin_log_entries(1)),
  'option_renamed Märchen Märchen & Sagen', 'the Protokoll says from what');
select throws_ok(format($$ select public.admin_rename_profile_option(%L, 'Lyrik') $$, :'maerchen_id'),
  '23505', 'option_label_taken', 'not to a label another genre has');
select throws_ok($$ select public.admin_rename_profile_option(gen_random_uuid(), 'X') $$,
  'P0002', 'option_not_found', 'an unknown option');

select tests.as_server();
select throws_ok(format($$ update public.profile_options set key = 'maerchen' where id = %L $$, :'maerchen_id'),
  '23514', 'option_key_fixed', 'a key never changes, not even for the server');

-- ------------------------------------------------------------------ ordering

select tests.act_as(:'nina_id');
select id as lyrik_id from public.profile_options where kind = 'genre' and key = 'lyrik' \gset
select (select count(*)::int from public.admin_log_entries(200) where action = 'options_reordered') as reorders_before \gset
select public.admin_move_profile_option(:'lyrik_id', -1);
select is((select array_agg(key order by position) from public.profile_options where kind = 'genre' and retired_at is null),
  array['literarische-fiktion', 'klassiker', 'krimi-thriller', 'fantasy-sf', 'romance', 'historischer-roman',
        'sachbuch', 'lyrik', 'biografie-memoir', 'young-adult', 'maerchen-sagen'],
  'up one place');
select public.admin_move_profile_option(:'lyrik_id', -1);
select is((select key from public.profile_options where kind = 'genre' and retired_at is null order by position limit 1 offset 6),
  'lyrik', 'and once more');
select is((select count(*)::int from public.admin_log_entries(200) where action = 'options_reordered'), :reorders_before + 1,
  'one Protokoll line while she keeps ordering the same list');
select public.admin_move_profile_option(:'maerchen_id', 1);
select is((select key from public.profile_options where kind = 'genre' and retired_at is null order by position desc limit 1),
  'maerchen-sagen', 'the last one does not move down');
select throws_ok(format($$ select public.admin_move_profile_option(%L, 2) $$, :'lyrik_id'),
  '23514', 'option_step_invalid', 'one place at a time');

-- ------------------------------------------------------------------ retiring

-- Lena, Mia and whoever of the seed reads Lyrik.
select tests.as_server();
select count(*)::int as lyrik_members from public.profiles where 'lyrik' = any(genres) \gset
select tests.act_as(:'nina_id');
select ok(:lyrik_members >= 2, 'Lena and Mia read Lyrik');
select is((select members from public.admin_profile_options() where id = :'lyrik_id'), :lyrik_members,
  'the Orga sees how many profiles have it');
select public.admin_retire_profile_option(:'lyrik_id');
select ok((select retired_at is not null from public.profile_options where id = :'lyrik_id'), 'lyrik is retired');
select is((select action || ' ' || target_label || ' ' || (detail ->> 'members') from public.admin_log_entries(1)),
  'option_retired Lyrik ' || :lyrik_members, 'the Protokoll says how many had it');
select is((select genres from public.profiles where id = :'mia_id'), array['lyrik'],
  'it stays on the profiles that have it');
select ok(exists (select 1 from public.profile_options where id = :'lyrik_id'), 'and the row stays, with its label');
select throws_ok(format($$ select public.admin_move_profile_option(%L, 1) $$, :'lyrik_id'),
  '23514', 'option_retired', 'a retired one has no place to move');
select lives_ok(format($$ select public.admin_retire_profile_option(%L) $$, :'lyrik_id'), 'retiring twice is quiet');

select tests.act_as(:'mia_id');
select lives_ok($$ update public.profiles set genres = array['lyrik', 'klassiker'] where id = auth.uid() $$,
  'she keeps it while changing her other genres');
select is((select genres from public.profiles where id = auth.uid()), array['lyrik', 'klassiker'], 'still hers');

-- Matching keeps counting it: both have lyrik, and the reason names it.
select tests.act_as(:'lena_id');
select ok(exists (select 1 from jsonb_array_elements(public.shared_with(:'mia_id')) r
                   where r ->> 'kind' = 'genre' and r -> 'keys' ? 'lyrik'),
  'a retired genre still counts for "Was euch verbindet"');

select tests.act_as(:'mia_id');
select lives_ok($$ update public.profiles set genres = array['klassiker'] where id = auth.uid() $$, 'she can let it go');
select throws_ok($$ update public.profiles set genres = array['klassiker', 'lyrik'] where id = auth.uid() $$,
  '23514', 'new row for relation "profiles" violates check constraint "profiles_genres_known"',
  'but not pick it again: it is no longer offered');

select tests.act_as(:'lena_id');
select is((select genres from public.profiles where id = :'lena_id'), array['lyrik', 'maerchen-sagen', 'andere'],
  'Lena keeps it: her profile is untouched');

-- ------------------------------------------------------------------ restoring

select tests.act_as(:'nina_id');
select public.admin_add_profile_option('genre', 'Lyrik') as lyrik2_id \gset
select is((select key from public.profile_options where id = :'lyrik2_id'), 'lyrik-2',
  'a key that ever existed is never given again');
select throws_ok(format($$ select public.admin_restore_profile_option(%L) $$, :'lyrik_id'),
  '23505', 'option_label_taken', 'restoring is refused while an offered one has its label');
select public.admin_retire_profile_option(:'lyrik2_id');
select public.admin_restore_profile_option(:'lyrik_id');
select ok((select retired_at is null from public.profile_options where id = :'lyrik_id'), 'restored');
select is((select key from public.profile_options where kind = 'genre' and retired_at is null order by position desc limit 1),
  'lyrik', 'at the end of the list');
select is((select action from public.admin_log_entries(1)), 'option_restored', 'in the Protokoll');

select * from finish();
rollback;
