-- Members on the map and one member's profile sheet (#10–#13):
--   supabase test db
--
-- map_members() and member_profile() through the gate in both directions, as
-- real members: an unfinished member sees nobody on the map and is seen by
-- nobody; a complete member sees complete members and herself (is_me); the
-- sheet carries what the sheet draws and nothing of the account. Counts are of
-- named rows only, never of the table.

begin;
select plan(35);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('MAPS', 'map tests', 10);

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

create or replace function tests.fill(p_id uuid)
returns void language sql as $$
  update public.profiles
    set birth_date = '1988-06-15', city = 'Hamburg', lat = 53.5511, lng = 9.9937, genres = array['romance']
    where id = p_id;
  insert into public.profile_weekends (profile_id, weekend_id)
    values (p_id, 'cccccccc-0000-4000-8000-000000000001');
  insert into public.books (profile_id, kind, position, title)
    values (p_id, 'top', 1, 'Lieblingsbuch'), (p_id, 'top', 2, 'Zweites Lieblingsbuch'), (p_id, 'top', 3, 'Drittes Lieblingsbuch');
$$;

insert into public.weekends (id, title, starts_on, ends_on, location, is_active, volume) values
  ('cccccccc-0000-4000-8000-000000000001', 'Kartenwochenende', '2026-05-01', '2026-05-03', 'Eifel', true, 9002),
  ('cccccccc-0000-4000-8000-000000000002', 'Altes Wochenende', '2024-05-01', '2024-05-03', 'Harz', true, 9001);

select tests.signup('kana@example.com', '{"name":"Ana","invite_code":"MAPS"}'::jsonb)  as ana_id \gset
select tests.signup('kbea@example.com', '{"name":"Bea","invite_code":"MAPS"}'::jsonb)  as bea_id \gset
select tests.signup('kcleo@example.com', '{"name":"Cleo","invite_code":"MAPS"}'::jsonb) as cleo_id \gset
select tests.signup('knina@example.com', '{"name":"Nina","invite_code":"MAPS"}'::jsonb) as nina_id \gset

select tests.fill(:'ana_id');
select tests.fill(:'bea_id');
select tests.fill(:'cleo_id');

-- Bea has everything the sheet can show, including a weekend the organizer has
-- retired since she picked it.
update public.profiles
   set genres = array['lyrik', 'andere'], genre_other = 'Briefromane', bio = 'Lese gern laut vor.',
       avatar_path = :'bea_id' || '/avatar.jpg', city = 'Kiel', lat = 54.3233, lng = 10.1228, birth_date = '1979-06-15'
 where id = :'bea_id';
insert into public.profile_weekends (profile_id, weekend_id)
  values (:'bea_id', 'cccccccc-0000-4000-8000-000000000002');
insert into public.books (profile_id, kind, position, title, author) values
  (:'bea_id', 'top', 4, 'Middlemarch', 'George Eliot'),
  (:'bea_id', 'hate', 1, 'Ulysses', 'James Joyce'),
  (:'bea_id', 'hate', 2, 'Moby Dick', null);
update public.weekends set is_active = false where id = 'cccccccc-0000-4000-8000-000000000002';

update public.profiles set completed_at = now() where id in (:'ana_id', :'bea_id');
-- Cleo has everything but has not finished the wizard. Nina is the organizer
-- and has filled in nothing.
update public.accounts set role = 'admin' where id = :'nina_id';

-- --------------------------------------------------------- the shape, the grants

select is(
  (select proargnames from pg_proc where oid = 'public.map_members()'::regprocedure),
  array['id', 'name', 'age', 'city', 'lat', 'lng', 'city2', 'lat2', 'lng2', 'avatar_path', 'updated_at',
        'weekend_ids', 'is_me', 'is_host'],
  'map_members() returns what a marker needs, and nothing of the account');
select is(
  (select proargnames from pg_proc where oid = 'public.member_profile(uuid)'::regprocedure),
  array['p_id', 'id', 'name', 'age', 'city', 'city2', 'avatar_path', 'updated_at', 'weekend_volumes', 'genres',
        'genre_other', 'top_books', 'hate_books', 'bio', 'is_host', 'sub_books', 'top_screens',
        'reading_language', 'drinks', 'drink_other', 'emojis', 'hobbies', 'hobby_other', 'top_screen_covers',
        'job', 'birthday', 'screens', 'reading_formats', 'pets', 'sub_range', 'sub_count',
        'autobuy_authors', 'weekends', 'dream_city', 'recommended_book'],
  'member_profile() returns what the sheet draws: no phone, no role, no invite, no consent, no pin, no handles');
select ok(not has_function_privilege('anon', 'public.map_members()', 'execute'),
  'a visitor cannot call map_members()');
select ok(not has_function_privilege('anon', 'public.member_profile(uuid)', 'execute'),
  'nor member_profile()');

-- ------------------------------------------------------ an unfinished member

select tests.act_as(:'cleo_id');

select is((select count(*)::int from public.map_members()), 0,
  'a member who has not finished sees nobody on the map, not even herself');
select is((select count(*)::int from public.member_profile(:'ana_id')), 0,
  'and cannot open a complete member''s profile');
select is((select name from public.member_profile(:'cleo_id')), 'Cleo',
  'but can read her own');

-- ------------------------------------------------------- a complete member

reset role;
select tests.act_as(:'ana_id');

select is((select count(*)::int from public.map_members() where id = :'bea_id'), 1,
  'a complete member sees another complete member on the map');
select is((select is_me from public.map_members() where id = :'ana_id'), true,
  'and herself, marked as herself');
select is((select is_me from public.map_members() where id = :'bea_id'), false,
  'nobody else is marked as her');
select is((select count(*)::int from public.map_members() where is_me), 1,
  'exactly one marker is hers');
select is((select count(*)::int from public.map_members() where id in (:'cleo_id', :'nina_id')), 0,
  'members who have not finished are not on her map, the organizer included');
select is((select count(*)::int from public.member_profile(:'cleo_id')), 0,
  'nor can she open their profiles');
select is((select count(*)::int from public.member_profile(gen_random_uuid())), 0,
  'an unknown id is the same nothing');

select is(
  (select row(name, age, city)::text from public.map_members() where id = :'bea_id'),
  row('Bea', extract(year from age((now() at time zone 'Europe/Berlin')::date, date '1979-06-15'))::int, 'Kiel')::text,
  'a marker carries her name, her exact age and her city');
select is(
  (select row(m.lat, m.lng)::text from public.map_members() m where m.id = :'bea_id'),
  (select row(p.lat, p.lng)::text from public.profiles p where p.id = :'bea_id'),
  'at the stored, jittered pin');
select isnt(
  (select lat from public.map_members() where id = :'bea_id'), 54.3233::double precision,
  'which is not the city centre that was sent');
select is((select avatar_path from public.map_members() where id = :'bea_id'), :'bea_id' || '/avatar.jpg',
  'with her photo''s path');
select is(
  (select weekend_ids from public.map_members() where id = :'bea_id'),
  array['cccccccc-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000002']::uuid[],
  'and every weekend she is linked to, a retired one included, for the filter');

-- ------------------------------------------------------------- the sheet

select is((select row(name, age, city, avatar_path)::text from public.member_profile(:'bea_id')),
  row('Bea', extract(year from age((now() at time zone 'Europe/Berlin')::date, date '1979-06-15'))::int, 'Kiel',
      :'bea_id' || '/avatar.jpg')::text,
  'the sheet''s head: name, age, city, photo');
select is((select weekend_volumes from public.member_profile(:'bea_id')),
  array[9001, 9002],
  'her weekends as volumes (numbers, ascending; never the titles), the retired one included');
select is((select weekends from public.member_profile(:'bea_id')),
  '[{"id":"cccccccc-0000-4000-8000-000000000002","title":"Volume 9001","volume":9001,"starts_on":"2024-05-01"},{"id":"cccccccc-0000-4000-8000-000000000001","title":"Volume 9002","volume":9002,"starts_on":"2026-05-01"}]'::jsonb,
  'and as the weekends themselves (how each one reads: its title, or „Volume N“), the retired one included');
select is((select genres from public.member_profile(:'bea_id')), array['lyrik', 'andere'],
  'her genres in her order');
select is((select genre_other from public.member_profile(:'bea_id')), 'Briefromane',
  'with her own wording for "andere"');
select is((select top_books from public.member_profile(:'bea_id')),
  '[{"title":"Lieblingsbuch","author":null,"cover":null,"isbn":null,"blurb":null},{"title":"Zweites Lieblingsbuch","author":null,"cover":null,"isbn":null,"blurb":null},{"title":"Drittes Lieblingsbuch","author":null,"cover":null,"isbn":null,"blurb":null},{"title":"Middlemarch","author":"George Eliot","cover":null,"isbn":null,"blurb":null}]'::jsonb,
  'her top books in order');
select is((select hate_books from public.member_profile(:'bea_id')),
  '[{"title":"Ulysses","author":"James Joyce","cover":null,"isbn":null,"blurb":null},{"title":"Moby Dick","author":null,"cover":null,"isbn":null,"blurb":null}]'::jsonb,
  'the ones she could not stand, in order');
select is((select bio from public.member_profile(:'bea_id')), 'Lese gern laut vor.', 'and her bio');
select is((select hate_books from public.member_profile(:'ana_id')), '[]'::jsonb,
  'an empty list is an empty list, not null');

-- --------------------------------------------------------------- the organizer

reset role;
select tests.act_as(:'nina_id');

select is((select count(*)::int from public.map_members()), 0,
  'an organizer whose own profile is not complete sees nobody on the map either: it is no admin view');
select is((select count(*)::int from public.member_profile(:'cleo_id')), 0,
  'nor an unfinished member''s sheet');

-- ------------------------------------------------------- finishing opens up

reset role;
select tests.act_as(:'cleo_id');
select isnt(public.complete_profile(), null, 'Cleo finishes her profile');
select is((select count(*)::int from public.map_members() where id in (:'ana_id', :'bea_id', :'cleo_id')), 3,
  'and now sees both of them and herself');
select is((select is_me from public.map_members() where id = :'cleo_id'), true, 'herself as herself');

reset role;
select tests.act_as(:'ana_id');
select is((select count(*)::int from public.map_members() where id = :'cleo_id'), 1,
  'and is on Ana''s map, without anybody doing anything else');
select is((select name from public.member_profile(:'cleo_id')), 'Cleo', 'with her sheet');

reset role;
select * from finish();
rollback;
