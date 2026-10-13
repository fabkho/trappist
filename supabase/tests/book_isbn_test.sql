-- ISBN and Klappentext stored with a book (r10, the sheet another member's book opens):
--   supabase test db
--
-- set_books takes isbn (digits, ISBN-13 or -10) and blurb (up to 2000 characters), keeps what she has when she
-- saves the list again without them, refuses a malformed ISBN; member_profile and export_my_data carry both.

begin;
select plan(9);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('ISBNS', 'cover tests', 10);

create or replace function tests.signup(p_email text, p_name text)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          p_email, jsonb_build_object('terms_accepted', true, 'invite_code', 'ISBNS', 'name', p_name),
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

select tests.signup('isbn-lena@example.com', 'Lena') as lena_id \gset
select tests.complete(:'lena_id');
select tests.act_as(:'lena_id');

select lives_ok(
  $$ select public.set_books('top', '[{"title":"Piranesi","author":"Susanna Clarke","isbn":"978-1-63557-563-7","blurb":" Ein Haus. "},{"title":"Stoner"},{"title":"Emma"}]') $$,
  'a list with ISBN and Klappentext for one book');
select results_eq(
  $$ select title, isbn, blurb from public.books where profile_id = auth.uid() and kind = 'top' order by position $$,
  $$ values ('Piranesi'::text, '9781635575637'::text, 'Ein Haus.'::text), ('Stoner', null, null), ('Emma', null, null) $$,
  'is saved, the ISBN as digits, the other book without');

select lives_ok(
  $$ select public.set_books('top', '[{"title":"Stoner"},{"title":"Piranesi","author":"Susanna Clarke"},{"title":"Emma"}]') $$,
  'saving the list again, reordered, without them');
select results_eq(
  $$ select title, isbn, blurb from public.books where profile_id = auth.uid() and kind = 'top' order by position $$,
  $$ values ('Stoner'::text, null::text, null::text), ('Piranesi', '9781635575637', 'Ein Haus.'), ('Emma', null, null) $$,
  'keeps the ISBN and Klappentext she has for the same title and author');

select is((select b ->> 'isbn' from public.member_profile(auth.uid()) mp, jsonb_array_elements(mp.top_books) b where b ->> 'title' = 'Piranesi'),
  '9781635575637', 'member_profile carries the ISBN');
select is((select b ->> 'blurb' from public.member_profile(auth.uid()) mp, jsonb_array_elements(mp.top_books) b where b ->> 'title' = 'Piranesi'),
  'Ein Haus.', 'and the Klappentext');
select is((select b ->> 'isbn' from jsonb_array_elements(public.export_my_data() -> 'books') b where b ->> 'title' = 'Piranesi'),
  '9781635575637', 'export_my_data carries the ISBN');

select throws_ok(
  $$ select public.set_books('top', '[{"title":"X","isbn":"12345"}]') $$,
  '23514', null, 'a malformed ISBN is refused');
select throws_ok(
  format($$ select public.set_books('top', jsonb_build_array(jsonb_build_object('title', 'X', 'blurb', %L))) $$, repeat('a', 2001)),
  '23514', null, 'a Klappentext over 2000 characters is refused');

select * from finish();
rollback;
