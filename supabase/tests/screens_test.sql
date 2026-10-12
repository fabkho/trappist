-- Lieblings-Serien & Filme as rows (20270312120000_screens_tmdb.sql):
--   supabase test db
--
-- public.screens is read as her own, written only through set_screens (none to ten, no minimum; the same
-- entry or title not twice); profiles.top_screens is a mirror of
-- the titles and a write to it by the app cached from before turns into rows; the sheet, the export and the
-- matching read the rows (a TMDB entry is one title by its id, a typed one by its folded title).

begin;
select plan(52);

create schema if not exists tests;

insert into public.invite_codes (code, label, max_uses) values ('SCREENS', 'screens tests', 20);

create or replace function tests.signup(p_email text, p_name text)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          p_email, jsonb_build_object('terms_accepted', true, 'invite_code', 'SCREENS', 'name', p_name),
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
  insert into public.books (profile_id, kind, position, title) values (p_id, 'top', 1, 'Serienbuch ' || md5(p_id::text));
  update public.profiles set completed_at = now() where id = p_id;
end;
$$;

create or replace function tests.act_as(p_id uuid)
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
  set local role authenticated;
end;
$$;

-- The kinds of the reasons between a and b, from a's side.
create or replace function tests.kinds(p_a uuid, p_b uuid)
returns text[] language plpgsql as $$
declare v_kinds text[];
begin
  perform tests.act_as(p_a);
  select coalesce(array_agg(r ->> 'kind' order by i), '{}') into v_kinds
    from jsonb_array_elements(public.shared_with(p_b)) with ordinality t(r, i);
  reset role;
  return v_kinds;
end;
$$;

select tests.signup('screens-lena@example.com', 'Lena') as lena_id \gset
select tests.signup('screens-mia@example.com', 'Mia') as mia_id \gset
select tests.signup('screens-ida@example.com', 'Ida') as ida_id \gset
select tests.signup('screens-eva@example.com', 'Eva') as eva_id \gset
select tests.complete(:'lena_id');
select tests.complete(:'mia_id');
select tests.complete(:'ida_id');

\set p1 'screens/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.jpg'
\set p2 'screens/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.jpg'

-- Ids of this run only (TMDB's ids are small numbers; the tests use high ones nobody has).
select 900000000 + (random() * 1000000)::int as ida_tv, 910000000 + (random() * 1000000)::int as ida_film,
       920000000 + (random() * 1000000)::int as other_tv \gset
select 'Probeserie ' || md5(random()::text) as ta,
       'Probefilm ' || md5(random()::text) as tb,
       'Probestaffel ' || md5(random()::text) as tc \gset

-- ------------------------------------------------------------ the table

select is((select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relname = 'screens' and c.relrowsecurity), 1,
  'screens has row level security');

select tests.act_as(:'lena_id');
select throws_ok(format($$ insert into public.screens (profile_id, position, title) values (%L, 1, 'Direkt') $$, :'lena_id'),
  '42501', null, 'a member cannot write a row directly (only set_screens does)');
select throws_ok($$ delete from public.screens $$, '42501', null, 'nor delete one');
reset role;

-- ------------------------------------------------------------ set_screens

select tests.act_as(:'lena_id');
select lives_ok(format($$ select public.set_screens(%L::jsonb) $$, jsonb_build_array(
    jsonb_build_object('title', :'ta', 'kind', 'tv', 'tmdb_id', :ida_tv, 'year', 2019, 'poster', :'p1'),
    jsonb_build_object('title', :'tb', 'kind', 'movie', 'tmdb_id', :ida_film, 'year', 2005),
    jsonb_build_object('title', :'tc'))),
  'three titles are saved: two from TMDB, one typed');
select results_eq($$ select position::int, title, kind, tmdb_id, year::int, poster from public.screens order by position $$,
  format($$ values (1, %L, 'tv', %s, 2019, %L), (2, %L, 'movie', %s, 2005, null), (3, %L, null, null::int, null::int, null) $$,
         :'ta', :ida_tv, :'p1', :'tb', :ida_film, :'tc'),
  'in her order, with kind, TMDB id, year and poster, none for the typed one');
select is((select top_screens from public.profiles where id = auth.uid()), array[:'ta', :'tb', :'tc'],
  'the old text array mirrors the titles');
reset role;

select tests.act_as(:'mia_id');
select is((select count(*)::int from public.screens where profile_id = :'lena_id'), 0,
  'another member reads none of her rows');
reset role;

select tests.act_as(:'lena_id');
select lives_ok(format($$ select public.set_screens(%L::jsonb) $$, jsonb_build_array(
    jsonb_build_object('title', :'tb', 'kind', 'movie', 'tmdb_id', :ida_film, 'year', 2005, 'poster', :'p2'),
    jsonb_build_object('title', :'ta', 'kind', 'tv', 'tmdb_id', :ida_tv, 'year', 2019),
    jsonb_build_object('title', :'tc'))),
  'a list is replaced as a whole, in the new order');
select results_eq($$ select title, poster from public.screens order by position $$,
  format($$ values (%L, %L), (%L, %L), (%L, null) $$, :'tb', :'p2', :'ta', :'p1', :'tc'),
  'and a poster she has stays with its title when the list is sent without it');

select lives_ok(format($$ select public.set_screens(%L::jsonb) $$, jsonb_build_array(
    jsonb_build_object('title', :'ta'), jsonb_build_object('title', :'tb'))),
  'two titles are fine: a list is none to ten (no minimum of three)');
select is((select count(*)::int from public.screens), 2, 'two rows');
select lives_ok(format($$ select public.set_screens(%L::jsonb) $$, jsonb_build_array(jsonb_build_object('title', :'ta'))),
  'and one');
select throws_ok(format($$ select public.set_screens(%L::jsonb) $$,
    (select jsonb_agg(jsonb_build_object('title', 'T' || g)) from generate_series(1, 11) g)),
  '23514', 'screens_too_many', 'eleven are refused');
select lives_ok(format($$ select public.set_screens(%L::jsonb) $$,
    (select jsonb_agg(jsonb_build_object('title', 'T' || g)) from generate_series(1, 10) g)),
  'ten are fine');
select is((select count(*)::int from public.screens), 10, 'ten rows');
select throws_ok(format($$ select public.set_screens(%L::jsonb) $$, jsonb_build_array(
    jsonb_build_object('title', :'ta', 'kind', 'tv', 'tmdb_id', :ida_tv), jsonb_build_object('title', :'tb'),
    jsonb_build_object('title', :'ta', 'kind', 'tv', 'tmdb_id', :ida_tv))),
  '23514', 'screens_duplicate', 'the same TMDB entry twice is refused');
select throws_ok(format($$ select public.set_screens(%L::jsonb) $$, jsonb_build_array(
    jsonb_build_object('title', :'ta'), jsonb_build_object('title', :'tb'), jsonb_build_object('title', upper(:'ta') || ' '))),
  '23514', 'screens_duplicate', 'and the same title, whatever its case');
select throws_ok(format($$ select public.set_screens(%L::jsonb) $$, jsonb_build_array(
    jsonb_build_object('title', :'ta', 'kind', 'tv'), jsonb_build_object('title', :'tb'), jsonb_build_object('title', :'tc'))),
  '23514', null, 'a kind without an id is refused (they come together)');
select throws_ok(format($$ select public.set_screens(%L::jsonb) $$, jsonb_build_array(
    jsonb_build_object('title', :'ta', 'poster', 'http://tmdb.org/x.jpg'), jsonb_build_object('title', :'tb'), jsonb_build_object('title', :'tc'))),
  '23514', null, 'a poster that is no path in our bucket is refused');
select throws_ok($$ select public.set_screens('{"a": 1}'::jsonb) $$, '23514', 'screens_items_invalid', 'a list that is no array is refused');
select is((select count(*)::int from public.screens), 10, 'a refused list changes nothing');

select lives_ok($$ select public.set_screens('[]'::jsonb) $$, 'an empty list clears the section');
select is((select count(*)::int from public.screens), 0, 'no rows');
select is((select top_screens from public.profiles where id = auth.uid()), null::text[], 'and the mirror is empty');
reset role;

select set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
set local role anon;
select throws_ok($$ select public.set_screens('[]'::jsonb) $$, '42501', null, 'a visitor cannot call it');
reset role;

-- ----------------------------------------------- the app cached from before

-- It writes profiles.top_screens (up to three titles, free text): rows again, and what is known stays.
select tests.act_as(:'lena_id');
select public.set_screens(jsonb_build_array(
    jsonb_build_object('title', :'ta', 'kind', 'tv', 'tmdb_id', :ida_tv, 'year', 2019, 'poster', :'p1'),
    jsonb_build_object('title', :'tb'), jsonb_build_object('title', :'tc')));
update public.profiles set top_screens = array[:'tc', upper(:'ta'), 'Etwas Neues'] where id = auth.uid();
select results_eq($$ select title, tmdb_id, poster from public.screens order by position $$,
  format($$ values (%L, null::int, null), (%L, %s, %L), ('Etwas Neues', null::int, null) $$, :'tc', upper(:'ta'), :ida_tv, :'p1'),
  'a write to top_screens becomes rows: a title she had keeps its TMDB entry and poster, a new one is plain');
update public.profiles set top_screens = array[:'tc', 'Etwas Neues'] where id = auth.uid();
select is((select count(*)::int from public.screens), 2, 'two titles, as that app wrote them');
select lives_ok(format($$ select public.set_screens(%L::jsonb) $$, jsonb_build_array(
    jsonb_build_object('title', :'tc'), jsonb_build_object('title', 'Etwas Neues'))),
  'a list of two she already has can be saved again');
select lives_ok(format($$ select public.set_screens(%L::jsonb) $$, jsonb_build_array(
    jsonb_build_object('title', :'tc'), jsonb_build_object('title', 'Etwas Anderes'))),
  'and so can another two: no minimum');
select lives_ok(format($$ select public.set_screens(%L::jsonb) $$, jsonb_build_array(
    jsonb_build_object('title', :'tc'), jsonb_build_object('title', 'Etwas Neues'))),
  'and back');
reset role;

-- The old app's poster, stored by title afterwards (the function `books`), reaches the row.
select set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
set local role service_role;
select public.store_screen_poster('Etwas Neues', :'p2');
reset role;
select is((select poster from public.screens where profile_id = :'lena_id' and title = 'Etwas Neues'), :'p2',
  'a poster stored by title is found by the plain title''s row');

-- ------------------------------------------------------------ the sheet

select tests.act_as(:'lena_id');
select public.set_screens(jsonb_build_array(
    jsonb_build_object('title', :'ta', 'kind', 'tv', 'tmdb_id', :ida_tv, 'year', 2019, 'poster', :'p1'),
    jsonb_build_object('title', :'tb', 'kind', 'movie', 'tmdb_id', :ida_film, 'year', 2005),
    jsonb_build_object('title', :'tc')));
reset role;
select tests.act_as(:'mia_id');
select is((select screens from public.member_profile(:'lena_id')),
  jsonb_build_array(
    jsonb_build_object('title', :'ta', 'kind', 'tv', 'tmdb_id', :ida_tv, 'year', 2019, 'poster', :'p1'),
    jsonb_build_object('title', :'tb', 'kind', 'movie', 'tmdb_id', :ida_film, 'year', 2005, 'poster', null),
    jsonb_build_object('title', :'tc', 'kind', null, 'tmdb_id', null, 'year', null, 'poster', null)),
  'a member''s sheet carries the rows');
select is((select top_screen_covers from public.member_profile(:'lena_id')), array[:'p1', null, null]::text[],
  'and top_screen_covers, for the app cached from before, from the rows');
select is((select screens from public.member_profile(:'mia_id')), '[]'::jsonb, 'no screens, an empty list');
reset role;

-- ---------------------------------------------------------- the export

select tests.act_as(:'lena_id');
select is((select jsonb_array_length(public.export_my_data() -> 'screens')), 3, 'her export lists her screens');
select is((select public.export_my_data() -> 'screens' -> 0 ->> 'tmdb_id'), :'ida_tv', 'with the TMDB id');
select is((select public.export_my_data() -> 'profile' -> 'top_screen_covers'), to_jsonb(array[:'p1', null, null]::text[]),
  'and the poster of each title');
reset role;

-- ------------------------------------------------------------- matching

-- Mia: the same TMDB series as Lena; Ida: the same title, another TMDB entry (a different series of one name),
-- and a film of Lena's name typed; Eva is not complete (nobody to compare).
select tests.act_as(:'mia_id');
select public.set_screens(jsonb_build_array(
    jsonb_build_object('title', :'ta', 'kind', 'tv', 'tmdb_id', :ida_tv), jsonb_build_object('title', 'Mias Zwei'),
    jsonb_build_object('title', 'Mias Drei')));
reset role;
select tests.act_as(:'ida_id');
select public.set_screens(jsonb_build_array(
    jsonb_build_object('title', :'ta', 'kind', 'tv', 'tmdb_id', :other_tv), jsonb_build_object('title', 'Idas Zwei'),
    jsonb_build_object('title', 'Idas Drei')));
reset role;

select ok('screen' = any(tests.kinds(:'lena_id', :'mia_id')), 'the same TMDB entry is a shared title');
select ok(not ('screen' = any(tests.kinds(:'lena_id', :'ida_id'))),
  'two TMDB entries of one title are not (a film and a series, two series of one name)');

-- A typed title meets a picked one of the same folded title.
select tests.act_as(:'ida_id');
select public.set_screens(jsonb_build_array(
    jsonb_build_object('title', upper(:'tb')), jsonb_build_object('title', 'Idas Zwei'), jsonb_build_object('title', 'Idas Drei')));
reset role;
select ok('screen' = any(tests.kinds(:'lena_id', :'ida_id')), 'a title typed without TMDB data meets the picked one by its folded title');

-- ------------------------------------------- the server: backfill and refresh

-- Lena's third title is typed (no TMDB entry): the backfill finds it, the refresh keeps TMDB's six months.
select set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
set local role service_role;
select ok((public.screens_todo(100000, 0) -> 'screens') @> to_jsonb(array[:'tc']),
  'the backfill still has a typed title');
select is(public.attach_screen_tmdb(upper(:'tc'), 'tv', :other_tv + 7, 2020, 'Probestaffel Neu ' || :'tc', :'p2'), 1,
  'a typed title takes the TMDB entry it is (found by its folded title)');
reset role;
select is((select kind || ':' || tmdb_id || ':' || poster from public.screens where profile_id = :'lena_id' and position = 3),
  'tv:' || (:other_tv + 7) || ':' || :'p2', 'with kind, id and poster');
select ok((select tmdb_checked_at from public.screens where profile_id = :'lena_id' and position = 3) > now() - interval '1 minute',
  'and the date of its TMDB data');
select ok((select top_screens[3] from public.profiles where id = :'lena_id') like 'Probestaffel Neu %', 'the mirror follows the new title');

update public.screens set tmdb_checked_at = now() - interval '200 days' where profile_id = :'lena_id' and position in (1, 3);
select set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
set local role service_role;
select ok((public.screens_to_refresh(100000, 150) -> 'entries') @> jsonb_build_array(
    jsonb_build_object('kind', 'tv', 'tmdb_id', :ida_tv), jsonb_build_object('kind', 'tv', 'tmdb_id', :other_tv + 7)),
  'entries last fetched 200 days ago are due for the refresh');
select is(public.refresh_screen_tmdb('tv', :ida_tv, 'Neuer Name', 2018, null), 2,
  'the refresh updates every row that holds the entry (Lena''s and Mia''s)');
select is(public.forget_screen_tmdb('tv', :other_tv + 7), 1, 'an entry TMDB no longer has is forgotten');
reset role;
select is((select title || ':' || year || ':' || coalesce(poster, '-') from public.screens where profile_id = :'lena_id' and position = 1),
  'Neuer Name:2018:' || :'p1', 'the refreshed row has TMDB''s title and year, and keeps its poster when there is no new one');
select ok((select tmdb_checked_at > now() - interval '1 minute' from public.screens where profile_id = :'lena_id' and position = 1),
  'and a new check date');
select ok((select kind is null and tmdb_id is null and poster is null and tmdb_checked_at is null and title like 'Probestaffel Neu %'
             from public.screens where profile_id = :'lena_id' and position = 3),
  'the forgotten one is a typed title again');

select tests.act_as(:'mia_id');
select throws_ok($$ select public.refresh_screen_tmdb('tv', 1, 'x', 2000, null) $$, '42501', null, 'a member cannot call the server''s functions');
reset role;

select * from finish();
rollback;
