-- Lieblingsbücher (3 to 10) and the books she could not stand or leaves unread (0 to 10) (#7):
--   supabase test db
--
-- The list contract (up to ten, in order, title required), that a member
-- writes only her own, that set_books replaces a list atomically, and that a
-- complete profile cannot lose its last favourite.

begin;
select plan(38);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('BOOKS', 'book tests', 10);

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

select tests.signup('rosa@example.com', '{"name":"Rosa","invite_code":"BOOKS"}'::jsonb) as rosa_id \gset
select tests.signup('mira@example.com', '{"name":"Mira","invite_code":"BOOKS"}'::jsonb) as mira_id \gset

insert into public.books (profile_id, kind, position, title)
  values (:'mira_id', 'top', 1, 'Miras Lieblingsbuch');

-- ------------------------------------------------------------- table contract

select throws_ok(
  format($$ insert into public.books (profile_id, kind, position, title) values (%L, 'top', 11, 'Elf') $$,
         :'mira_id'),
  '23514', null, 'a list has ten places');
select lives_ok(
  format($$ insert into public.books (profile_id, kind, position, title) values (%L, 'hate', 10, 'Zehn') $$,
         :'mira_id'),
  'the tenth place exists');
delete from public.books where profile_id = :'mira_id' and kind = 'hate';
select throws_ok(
  format($$ insert into public.books (profile_id, kind, position, title) values (%L, 'meh', 1, 'Egal') $$,
         :'mira_id'),
  '23514', null, 'and only two kinds');
select throws_ok(
  format($$ insert into public.books (profile_id, kind, position, title) values (%L, 'top', 1, 'Doppelt') $$,
         :'mira_id'),
  '23505', null, 'one book per place');

-- ------------------------------------------------------------- as a member

select set_config('request.jwt.claims',
  json_build_object('sub', :'rosa_id', 'role', 'authenticated')::text, true);
set local role authenticated;

select lives_ok(
  $$ select public.set_books('top', '[{"title":"Middlemarch","author":"George Eliot"},
                                     {"title":"  Stoner  ","author":"  "},
                                     {"title":"Die Wand"}]') $$,
  'a member sets her top three');

select results_eq(
  $$ select position::int, title, author from public.books
     where profile_id = auth.uid() and kind = 'top' order by position $$,
  $$ values (1, 'Middlemarch', 'George Eliot'), (2, 'Stoner', null::text), (3, 'Die Wand', null) $$,
  'in the order she gave, tidied, a blank author being no author');

select lives_ok(
  $$ select public.set_books('top', '[{"title":"Der Zauberberg"}]') $$,
  'replacing the list');
select results_eq(
  $$ select position::int, title from public.books
     where profile_id = auth.uid() and kind = 'top' order by position $$,
  $$ values (1, 'Der Zauberberg') $$,
  'leaves exactly the new list, nothing of the old');

select throws_ok(
  $$ select public.set_books('top', (select jsonb_agg(jsonb_build_object('title', 'Buch ' || n)) from generate_series(1, 11) n)) $$,
  'books_too_many', 'eleven books are refused, in every list');
select throws_ok(
  $$ select public.set_books('sub', (select jsonb_agg(jsonb_build_object('title', 'Buch ' || n)) from generate_series(1, 11) n)) $$,
  'books_too_many', 'also for the SuB-Leichen');
select lives_ok(
  $$ select public.set_books('top', (select jsonb_agg(jsonb_build_object('title', 'Buch ' || n)) from generate_series(1, 10) n)) $$,
  'ten favourites are fine');
select results_eq(
  $$ select position::int, title from public.books
     where profile_id = auth.uid() and kind = 'top' and position in (1, 10) order by position $$,
  $$ values (1, 'Buch 1'), (10, 'Buch 10') $$,
  'in places one to ten');
select lives_ok(
  $$ select public.set_books('hate', (select jsonb_agg(jsonb_build_object('title', 'Nein ' || n)) from generate_series(1, 10) n)) $$,
  'ten Nicht meins are fine');
select lives_ok($$ select public.set_books('hate', '[]') $$, 'and none');
select lives_ok($$ select public.set_books('top', '[{"title":"Der Zauberberg"}]') $$,
  'before the profile is complete the favourites may be fewer than three (she is on her way)');
select throws_ok(
  $$ select public.set_books('top', '[{"title":"Gut"},{"title":"   "}]') $$,
  '23514', null, 'a list with a blank title is refused');
select throws_ok(
  $$ select public.set_books('top', '[{"title":"Gut"},{"author":"Nur eine Autorin"}]') $$,
  '23514', null, 'and so is one without a title at all');
select results_eq(
  $$ select title from public.books where profile_id = auth.uid() and kind = 'top' $$,
  $$ values ('Der Zauberberg') $$,
  'a refused list changes nothing: the old one is still there, whole');

select throws_ok(
  format($$ select public.set_books('top', jsonb_build_array(jsonb_build_object('title', %L))) $$,
         repeat('x', 121)),
  '23514', null, 'a title is at most 120 characters');
select throws_ok(
  format($$ select public.set_books('top', jsonb_build_array(jsonb_build_object('title', 'T', 'author', %L))) $$,
         repeat('x', 81)),
  '23514', null, 'an author at most 80');
select throws_ok(
  $$ select public.set_books('liebste', '[]') $$,
  'books_kind_unknown', 'only top and hate are lists');

select lives_ok(
  $$ select public.set_books('hate', '[{"title":"Ulysses","author":"James Joyce"}]') $$,
  'the books she could not stand are a list of their own');
select lives_ok($$ select public.set_books('hate', '[]') $$, 'and may be emptied, they are optional');
select is((select count(*)::int from public.books where profile_id = auth.uid() and kind = 'hate'), 0,
  'emptied means gone');

-- Somebody else's books.
select throws_ok(
  format($$ insert into public.books (profile_id, kind, position, title) values (%L, 'top', 2, 'Untergeschoben') $$,
         :'mira_id'),
  '42501', null, 'a member cannot add to somebody else''s list');

update public.books set title = 'Umbenannt' where profile_id = :'mira_id';
delete from public.books where profile_id = :'mira_id';

reset role;
select results_eq(
  format($$ select title from public.books where profile_id = %L $$, :'mira_id'),
  $$ values ('Miras Lieblingsbuch') $$,
  'nor rename or remove what is on it');

-- --------------------------------------------------- a complete profile's minimum

-- Rosa as she would be after the wizard (the fixture writes as the owner; how
-- completion is earned is profile_completion_test.sql).
insert into public.weekends (id, title, starts_on, ends_on, location)
  values ('33333333-3333-3333-3333-333333333333', 'Bücherwochenende', '2026-05-01', '2026-05-03', 'Eifel');
insert into public.profile_weekends (profile_id, weekend_id)
  values (:'rosa_id', '33333333-3333-3333-3333-333333333333');
update public.profiles
  set birth_date = '1985-06-15', city = 'Köln', lat = 50.9375, lng = 6.9603, genres = array['klassiker'],
      completed_at = now()
  where id = :'rosa_id';

select set_config('request.jwt.claims',
  json_build_object('sub', :'rosa_id', 'role', 'authenticated')::text, true);
set local role authenticated;

select lives_ok($$ select public.complete_profile() $$,
  'a profile completed with fewer than three favourites is not taken back');
select throws_ok(
  $$ select public.set_books('top', '[]') $$,
  'top_books_required', 'a complete profile cannot empty its favourites');
select throws_ok(
  $$ select public.set_books('top', '[{"title":"Emma"},{"title":"Persuasion"}]') $$,
  'top_books_required', 'nor keep fewer than three');
select lives_ok(
  $$ select public.set_books('top', '[{"title":"Emma","author":"Jane Austen"},{"title":"Persuasion"},{"title":"Sense and Sensibility"}]') $$,
  'but can swap them for three others');
select lives_ok(
  $$ select public.set_books('top', (select jsonb_agg(jsonb_build_object('title', 'Buch ' || n)) from generate_series(1, 10) n)) $$,
  'or for ten');
select lives_ok(
  $$ select public.set_books('top', '[{"title":"Emma","author":"Jane Austen"},{"title":"Persuasion"},{"title":"Sense and Sensibility"}]') $$,
  'and back to three');
select lives_ok(
  $$ select public.set_books('hate', '[]') $$,
  'and still empty the optional list');

-- Around the RPC, straight at the table: the deferred check catches it at
-- commit. `set constraints … immediate` brings that moment forward so the test
-- can see it inside its own transaction.
set constraints all immediate;
select throws_ok(
  $$ delete from public.books where profile_id = auth.uid() and kind = 'top' $$,
  'top_books_required', 'deleting the favourites directly is refused too');
select throws_ok(
  $$ delete from public.books where profile_id = auth.uid() and kind = 'top' and position = 3 $$,
  'top_books_required', 'and so is taking the third one away');
select throws_ok(
  $$ update public.books set kind = 'hate' where profile_id = auth.uid() and kind = 'top' $$,
  'top_books_required', 'and so is turning it into a disliked one');
set constraints all deferred;

-- ---------------------------------------------------------------- as a visitor

reset role;
select set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
set local role anon;

select throws_ok($$ select 1 from public.books limit 1 $$,
  '42501', null, 'a visitor cannot reach books');
select throws_ok($$ select public.set_books('top', '[]') $$,
  '42501', null, 'nor set any');

reset role;
select * from finish();
rollback;
