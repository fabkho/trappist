-- The wizard's fields on `profiles` (#7, #8):
--   supabase test db
--
-- What a client must not be able to get past by sending something else: the
-- age range, the jittered location, the genre list (one to three), the lengths, and the
-- columns a member may write at all. Acting as a real member throughout:
-- `set local role authenticated` with a jwt claim.

begin;
select plan(46);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('FIELDS', 'field tests', 10);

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

-- Great-circle distance in km, to judge the jitter by what a map would show.
create or replace function tests.km(lat1 float8, lng1 float8, lat2 float8, lng2 float8)
returns float8 language sql immutable as $$
  select 2 * 6371 * asin(sqrt(
    sin(radians(lat2 - lat1) / 2) ^ 2
    + cos(radians(lat1)) * cos(radians(lat2)) * sin(radians(lng2 - lng1) / 2) ^ 2));
$$;
grant usage on schema tests to authenticated;
grant execute on function tests.km(float8, float8, float8, float8) to authenticated;

select tests.signup('rosa@example.com', '{"name":"Rosa","invite_code":"FIELDS"}'::jsonb) as rosa_id \gset
select tests.signup('mira@example.com', '{"name":"Mira","invite_code":"FIELDS"}'::jsonb) as mira_id \gset

select (now() at time zone 'Europe/Berlin')::date as today \gset

-- Freiburg im Breisgau, as Photon reports its centre.
\set f_lat 47.9960901
\set f_lng 7.8494005

-- ---------------------------------------------------------- jitter, in bulk

-- Two hundred writes as the table owner: the trigger does not care who writes,
-- and a sample this size makes "always moved, never further than ~2 km"
-- something the test has actually seen rather than hoped for.
create temporary table jitter_sample (lat float8, lng float8);
do $$
declare i int; v_id uuid := (select id from auth.users where email = 'mira@example.com');
begin
  for i in 1..200 loop
    update public.profiles set city = 'Freiburg', lat = 47.9960901, lng = 7.8494005 where id = v_id;
    insert into jitter_sample select lat, lng from public.profiles where id = v_id;
    -- Clear it, so the next write is a fresh one rather than the same point.
    update public.profiles set city = null, lat = null, lng = null where id = v_id;
  end loop;
end;
$$;

-- The centre itself is never stored: jitter_point()'s ring starts at 100 m and profiles_prepare
-- rounds to six decimals (~11 cm), so a draw can land on the centre along ONE axis (a nearly
-- perpendicular draw: cos or sin ≈ 0), never on both. The distance is what is measured, and it
-- stays above ~100 m. (It used to read "lat = 47.9960901 or lng = 7.8494005" = 0: that failed in
-- about every hundredth run, whenever a draw fell almost perpendicular.)
select ok((select min(tests.km(:f_lat, :f_lng, lat, lng)) from jitter_sample) > 0.09,
  'no stored point is the centre that was sent: every draw keeps the ring''s ~100 m');
select ok((select max(tests.km(:f_lat, :f_lng, lat, lng)) from jitter_sample) <= 2.5,
  'and never further than ~2 km from it');
select ok((select max(tests.km(:f_lat, :f_lng, lat, lng)) from jitter_sample) > 1,
  'yet it really moves: some points land well away from the centre');
select ok((select count(distinct (lat, lng)) from jitter_sample) = 200,
  'and every write gets its own offset');
-- Every quadrant gets used, so the offset is not lopsided in one direction. A draw whose one axis
-- rounded onto the centre (see above) has a zero sign there and is no direction; there are at most
-- one or two of two hundred, and they do not count here.
select is((select count(distinct (sign(lat - :f_lat), sign(lng - :f_lng))) ::int from jitter_sample
            where lat <> :f_lat and lng <> :f_lng), 4,
  'the offsets spread in every direction');

-- ------------------------------------------------------------- as a member

select set_config('request.jwt.claims',
  json_build_object('sub', :'rosa_id', 'role', 'authenticated')::text, true);
set local role authenticated;

-- location
select lives_ok(
  format($$ update public.profiles set city = 'Freiburg im Breisgau', lat = %s, lng = %s
            where id = auth.uid() $$, :f_lat, :f_lng),
  'a member stores her city with its centre');

select ok((select lat <> :f_lat and lng <> :f_lng from public.profiles where id = auth.uid()),
  'what is stored for her is not the centre she sent');
select ok((select tests.km(:f_lat, :f_lng, lat, lng) <= 2.5 from public.profiles where id = auth.uid()),
  'but a point within ~2 km of it');

select lat as rosa_lat, lng as rosa_lng from public.profiles where id = :'rosa_id' \gset
update public.profiles set city = 'Freiburg im Breisgau', lat = :rosa_lat, lng = :rosa_lng
  where id = auth.uid();
select ok((select lat = :rosa_lat and lng = :rosa_lng from public.profiles where id = auth.uid()),
  'writing back the stored point keeps the pin where it is');

update public.profiles set bio = 'Liest gern draußen.' where id = auth.uid();
select ok((select lat = :rosa_lat and lng = :rosa_lng from public.profiles where id = auth.uid()),
  'and so does editing anything else');

select throws_ok(
  $$ update public.profiles set city = 'Wien', lat = 48.2082, lng = 16.3738 where id = auth.uid() $$,
  'location_outside_germany', 'a city outside Germany is refused (Vienna)');
select throws_ok(
  $$ update public.profiles set city = 'Paris', lat = 48.8566, lng = 2.3522 where id = auth.uid() $$,
  'location_outside_germany', 'and so is Paris');
select lives_ok(
  $$ update public.profiles set city = 'Flensburg', lat = 54.7836, lng = 9.4321 where id = auth.uid() $$,
  'a town at the border is not');
select throws_ok(
  $$ update public.profiles set city = 'Irgendwo', lat = null, lng = null where id = auth.uid() $$,
  '23514', null, 'a city without coordinates is refused');
select throws_ok(
  $$ update public.profiles set lat = 50.1, lng = null where id = auth.uid() $$,
  '23514', null, 'half a coordinate is refused');

-- date of birth: 18 to 99 years old on the day it is written
select throws_ok(
  format($$ update public.profiles set birth_date = %L where id = auth.uid() $$, (:'today'::date - interval '18 years' + interval '1 day')::date),
  'birth_date_out_of_range', 'a member who turns 18 tomorrow is too young');
select lives_ok(
  format($$ update public.profiles set birth_date = %L where id = auth.uid() $$, (:'today'::date - interval '18 years')::date),
  'one who turns 18 today is not');
select lives_ok(
  format($$ update public.profiles set birth_date = %L where id = auth.uid() $$, (:'today'::date - interval '100 years' + interval '1 day')::date),
  'nor one who is 99 until tomorrow');
select throws_ok(
  format($$ update public.profiles set birth_date = %L where id = auth.uid() $$, (:'today'::date - interval '100 years')::date),
  'birth_date_out_of_range', 'one who turns 100 today is out of range');
select throws_ok(
  format($$ update public.profiles set birth_date = %L where id = auth.uid() $$, (:'today'::date + 1)),
  'birth_date_out_of_range', 'a date still to come is no age');

-- genres: any number of distinct keys from the list (no maximum since 20270316120000)
select lives_ok(
  $$ update public.profiles set genres = '{}' where id = auth.uid() $$,
  'no genres at all is fine: they are a bonus');
select lives_ok(
  $$ update public.profiles set genres = array['lyrik'] where id = auth.uid() $$,
  'one genre is fine');
select lives_ok(
  $$ update public.profiles set genres = array['lyrik', 'klassiker', 'romance'] where id = auth.uid() $$,
  'three are fine');
select lives_ok(
  $$ update public.profiles set genres = array['lyrik', 'klassiker', 'romance', 'sachbuch'] where id = auth.uid() $$,
  'and a fourth: there is no maximum');
select throws_ok(
  $$ update public.profiles set genres = array['lyrik', 'lyrik'] where id = auth.uid() $$,
  '23514', null, 'the same genre twice is refused');
select throws_ok(
  $$ update public.profiles set genres = array['horror'] where id = auth.uid() $$,
  '23514', null, 'a genre outside the list is refused');
select throws_ok(
  $$ update public.profiles set genres = array['lyrik', 'horror'] where id = auth.uid() $$,
  '23514', null, 'also next to a listed one');
select throws_ok(
  $$ update public.profiles set genres = array['lyrik', null] where id = auth.uid() $$,
  '23514', null, 'a null among them is refused');
select throws_ok(
  $$ update public.profiles set genres = array['andere'] where id = auth.uid() $$,
  '23514', null, '"andere" without her own wording is refused');
select throws_ok(
  $$ update public.profiles set genres = array['lyrik', 'andere'] where id = auth.uid() $$,
  '23514', null, 'also as one of three');
select throws_ok(
  format($$ update public.profiles set genres = array['andere'], genre_other = %L where id = auth.uid() $$,
         repeat('x', 41)),
  '23514', null, 'her own wording is at most 40 characters');
select lives_ok(
  $$ update public.profiles set genres = array['lyrik', 'andere', 'klassiker'], genre_other = 'Graphic Novels'
     where id = auth.uid() $$,
  '"andere" with her own wording is fine, among three genres');
select is((select genre_other from public.profiles where id = auth.uid()), 'Graphic Novels',
  'and the wording is kept');
update public.profiles set genres = array['krimi-thriller', 'lyrik'], genre_other = 'wird verworfen'
  where id = auth.uid();
select is((select genre_other from public.profiles where id = auth.uid()), null,
  'without "andere" among the genres, her own wording is dropped');

-- lengths
select throws_ok(
  format($$ update public.profiles set bio = %L where id = auth.uid() $$, repeat('x', 301)),
  '23514', null, 'a bio is at most 300 characters');
select lives_ok(
  format($$ update public.profiles set bio = %L where id = auth.uid() $$, repeat('x', 300)),
  'and 300 is fine');
update public.profiles set bio = '   ' where id = auth.uid();
select is((select bio from public.profiles where id = auth.uid()), null, 'a blank bio is no bio');
select throws_ok(
  $$ update public.profiles set name = 'R' where id = auth.uid() $$,
  '23514', null, 'a name is at least two characters');

-- avatar path
select throws_ok(
  format($$ update public.profiles set avatar_path = %L where id = auth.uid() $$, :'mira_id' || '/avatar.jpg'),
  '23514', null, 'a member cannot point her profile at somebody else''s photo');

-- wizard progress
update public.profiles set wizard_step = 'top' where id = auth.uid();
update public.profiles set wizard_step = 'about' where id = auth.uid();
select is((select wizard_step from public.profiles where id = auth.uid()), 'top',
  'going back to an earlier step does not forget the later ones');
select throws_ok(
  $$ update public.profiles set wizard_step = 'irgendwo' where id = auth.uid() $$,
  '23514', null, 'and only real steps can be recorded');

-- privileges
select throws_ok(
  $$ update public.profiles set completed_at = now() where id = auth.uid() $$,
  '42501', null, 'a member cannot mark her own profile complete');
select throws_ok(
  $$ update public.profiles set created_at = now() where id = auth.uid() $$,
  '42501', null, 'nor rewrite when it was created');
select throws_ok(
  $$ insert into public.profiles (id, name) values (gen_random_uuid(), 'Neu') $$,
  '42501', null, 'nor create a profile herself');

update public.profiles set name = 'Umbenannt' where id = :'mira_id';
reset role;
select isnt((select name from public.profiles where id = :'mira_id'), 'Umbenannt',
  'a member cannot rename somebody else');

-- --------------------------------------------------------------- as a visitor

select set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
set local role anon;
select throws_ok($$ select 1 from public.profiles limit 1 $$,
  '42501', null, 'a visitor cannot reach profiles at all');

reset role;
select * from finish();
rollback;
