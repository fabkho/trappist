-- Covers stored with the book (decision.md, "Follow-ups outside the design"):
--   supabase test db
--
-- books.cover is a path in our bucket and nothing else; set_books keeps a
-- cover a member already has when she saves the list again (and takes a new
-- one when she sends it); the series' posters live in a table nobody but the
-- server writes, read next to top_screens by title; the sheet and the export
-- carry both; the bucket is public to read and closed to write.

begin;
select plan(32);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('COVERS', 'cover tests', 10);

create or replace function tests.signup(p_email text, p_name text)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          p_email, jsonb_build_object('terms_accepted', true, 'invite_code', 'COVERS', 'name', p_name),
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
  insert into public.books (profile_id, kind, position, title) values (p_id, 'top', 1, 'Coverbuch');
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

select tests.signup('covers-lena@example.com', 'Lena') as lena_id \gset
select tests.signup('covers-mia@example.com', 'Mia') as mia_id \gset
select tests.signup('covers-ida@example.com', 'Ida') as ida_id \gset
select tests.complete(:'lena_id');
select tests.complete(:'mia_id');

\set c1 'books/0123456789abcdef0123456789abcdef.jpg'
\set c2 'books/fedcba9876543210fedcba9876543210.png'
\set p1 'screens/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.jpg'

-- Titles of this run only: whatever posters the database holds already (the backfilled real ones, other tests)
-- must not matter. ta has a poster, tb was looked up in vain, tc nobody looked up, td is unknown to everyone.
select 'Testserie A ' || md5(random()::text) as ta,
       'Testserie B ' || md5(random()::text) as tb,
       'Testfilm C (2005) ' || md5(random()::text) as tc,
       'Testserie D ' || md5(random()::text) as td \gset

-- ------------------------------------------------------------ the bucket

select is((select public from storage.buckets where id = 'covers'), true,
  'the bucket covers is public to read');
select is((select count(*)::int from pg_policies
            where schemaname = 'storage' and tablename = 'objects' and policyname ilike '%cover%'), 0,
  'and no storage policy lets a member write to it (the service role does)');

-- ------------------------------------------------------------ books.cover

-- The lists below are short: a complete profile keeps three favourites (books_test.sql), so Lena is
-- not complete while they run, and is again after.
update public.profiles set completed_at = null where id = :'lena_id';
select tests.act_as(:'lena_id');

select lives_ok(
  format($$ select public.set_books('top', jsonb_build_array(
              jsonb_build_object('title', 'Middlemarch', 'author', 'George Eliot', 'cover', %L),
              jsonb_build_object('title', 'Stoner'))) $$, :'c1'),
  'a list with a cover for one book');
select results_eq(
  $$ select title, cover from public.books where profile_id = auth.uid() and kind = 'top' order by position $$,
  format($$ values ('Middlemarch'::text, %L::text), ('Stoner', null) $$, :'c1'),
  'is saved with it, the other without');

select lives_ok(
  $$ select public.set_books('top', '[{"title":"Stoner"},{"title":" Middlemarch ","author":"George Eliot"}]') $$,
  'saving the list again, reordered, without any cover');
select results_eq(
  $$ select title, cover from public.books where profile_id = auth.uid() and kind = 'top' order by position $$,
  format($$ values ('Stoner'::text, null::text), ('Middlemarch', %L::text) $$, :'c1'),
  'keeps the cover she has for the same title and author');

select lives_ok(
  $$ select public.set_books('top', '[{"title":"Middlemarch","author":"Eliot"}]') $$,
  'another author');
select is((select cover from public.books where profile_id = auth.uid() and kind = 'top'), null,
  'is another book: no cover');

select lives_ok(
  format($$ select public.set_books('top', jsonb_build_array(
              jsonb_build_object('title', 'Middlemarch', 'author', 'George Eliot', 'cover', %L))) $$, :'c1'),
  'a cover sent again');
select lives_ok(
  format($$ select public.set_books('top', jsonb_build_array(
              jsonb_build_object('title', 'Middlemarch', 'author', 'George Eliot', 'cover', %L))) $$, :'c2'),
  'a cover sent with the book');
select is((select cover from public.books where profile_id = auth.uid() and kind = 'top'), :'c2',
  'replaces the old one');

-- Her covers are found across the lists.
select lives_ok($$ select public.set_books('hate', '[{"title":"Middlemarch","author":"George Eliot"}]') $$,
  'the same book in another list');
select is((select cover from public.books where profile_id = auth.uid() and kind = 'hate'), :'c2',
  'and a book she lists again elsewhere has it too');

select throws_ok(
  $$ select public.set_books('top', '[{"title":"Emma","cover":"https://is1-ssl.mzstatic.com/x/400x600bb.jpg"}]') $$,
  '23514', null, 'a URL is no cover: only a path in our bucket');
select throws_ok(
  $$ select public.set_books('top', '[{"title":"Emma","cover":"avatars/someone/avatar.jpg"}]') $$,
  '23514', null, 'nor is a path in another bucket');
select throws_ok(
  $$ select public.set_books('top', '[{"title":"Emma","cover":"books/../../x.jpg"}]') $$,
  '23514', null, 'nor a path that climbs');
select is((select cover from public.books where profile_id = auth.uid() and kind = 'top'), :'c2',
  'a refused list changes nothing');

reset role;
update public.profiles set completed_at = now() where id = :'lena_id';

-- ------------------------------------------------- the screen posters

select tests.act_as(:'lena_id');
update public.profiles set top_screens = array[:'ta', :'tc', :'tb'] where id = auth.uid();
reset role;

select is(public.screen_key('  Stolz   und VORURTEIL (2005) '), 'stolz und vorurteil (2005)',
  'a title is remembered without regard to case and spacing');

-- The server's side, as the service role.
select set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
set local role service_role;
select public.store_screen_poster(lower(:'ta'), :'p1');
select public.store_screen_poster(:'tb', null);
select is(public.screens_to_look_up(array[:'ta', :'tb', :'td', '']),
  array[:'td'],
  'a title with a poster, or looked up in vain today, is not looked up again; a blank one never');
select is(public.attach_book_cover('Coverbuch', null, :'c1'), 1,
  'a cover reaches every book of that title without one (Mia''s)');
select is(public.attach_book_cover('Coverbuch', null, :'c2'), 0, 'and only those without one');
select ok((public.covers_todo(100000) -> 'screens') @> to_jsonb(array[:'tc'])
      and not ((public.covers_todo(100000) -> 'screens') ?| array[:'ta', :'tb']),
  'the backfill still has the title nobody looked up (tb was looked up in vain, ta has one)');
reset role;

select tests.act_as(:'mia_id');
select is(public.screen_covers(array[:'ta', :'tc', upper(:'ta')]),
  array[:'p1', null, :'p1'],
  'a member reads posters by title, null where there is none');
select throws_ok($$ select 1 from public.screen_posters $$, '42501', null,
  'but not the table');
select throws_ok(format($$ select public.store_screen_poster(%L, 'screens/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.jpg') $$, :'ta'),
  '42501', null, 'and cannot write a poster');
select throws_ok(format($$ select public.attach_book_cover('Coverbuch', null, %L) $$, :'c2'),
  '42501', null, 'nor give a book a cover through the server''s function');
reset role;

-- -------------------------------------------------------- the sheet

select tests.act_as(:'mia_id');
select results_eq(
  format($$ select top_books -> 0 ->> 'cover', hate_books -> 0 ->> 'cover', top_screens, top_screen_covers
              from public.member_profile(%L) $$, :'lena_id'),
  format($$ values (%L::text, %L::text, array[%L, %L, %L], array[%L, null, null]::text[]) $$,
         :'c2', :'c2', :'ta', :'tc', :'tb', :'p1'),
  'a member''s sheet carries each book''s cover and the posters beside top_screens');
select is((select top_screen_covers from public.member_profile(:'mia_id')), '{}'::text[],
  'no screens, no posters');
reset role;

select tests.act_as(:'ida_id');
select is((select count(*)::int from public.member_profile(:'lena_id')), 0,
  'a member still in the wizard sees no sheet, covers or not');
reset role;

-- ---------------------------------------------------------- the export

select tests.act_as(:'lena_id');
select is((select public.export_my_data() -> 'books' -> 0 ->> 'cover'), :'c2',
  'her export names each book''s cover path');
select is((select public.export_my_data() -> 'profile' -> 'top_screen_covers'),
  to_jsonb(array[:'p1', null, null]::text[]),
  'and the poster of each of her titles');
reset role;

-- ---------------------------------------------------------- a visitor

select set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
set local role anon;
select throws_ok(format($$ select public.screen_covers(array[%L]) $$, :'ta'), '42501', null,
  'a visitor cannot ask for posters');
reset role;

select * from finish();
rollback;
