-- „Stadt, in der ich gern mal leben würde“ and „Ein Buch, das ich jedem empfehlen würde“
-- (20270430120000_profile_dream_city_recommendation.sql):
--   supabase test db
--
-- profiles.dream_city (trimmed, 1–60, null; profiles_prepare), public.recommended_books and set_recommended_book()
-- (what the table holds, what lends the cover back, who may write and read it), the two fields through member_profile()
-- behind the profile gate and through admin_member(), the export (the new fields and everything it carried before), and
-- that neither of them is a matching input.

begin;
select plan(40);

create schema if not exists tests;

insert into public.invite_codes (code, label, max_uses) values ('R10DREAM', 'r10 dream city tests', 10);

create or replace function tests.signup(p_email text, p_name text)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          p_email, jsonb_build_object('terms_accepted', true, 'invite_code', 'R10DREAM', 'name', p_name),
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
  insert into public.books (profile_id, kind, position, title, author, cover, isbn, blurb)
  values (p_id, 'top', 1, 'Emma', 'Jane Austen', 'books/0123456789abcdef0123456789abcdef.jpg', '9783423142137', 'Eine Heiratsvermittlerin.');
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

select tests.signup('r10d-lena@example.com', 'Lena') as lena_id \gset
select tests.signup('r10d-mia@example.com', 'Mia') as mia_id \gset
select tests.signup('r10d-ida@example.com', 'Ida') as ida_id \gset
select tests.signup('r10d-nina@example.com', 'Nina') as nina_id \gset
select tests.complete(:'lena_id');
select tests.complete(:'mia_id');
-- Ida stays in the wizard.
update public.accounts set role = 'admin' where id = :'nina_id';
select version as cache_version from public.matching_cache_state \gset

-- --------------------------------------------------------------- the dream city

select tests.act_as(:'lena_id');

select lives_ok($$ update public.profiles set dream_city = '  Lissabon  ' where id = auth.uid() $$,
  'a city is fine');
select is((select dream_city from public.profiles where id = auth.uid()), 'Lissabon', '… trimmed');
select lives_ok($$ update public.profiles set dream_city = '   ' where id = auth.uid() $$, 'a blank one is fine');
select is((select dream_city from public.profiles where id = auth.uid()), null, '… and no city at all');
select lives_ok($$ update public.profiles set dream_city = repeat('a', 60) where id = auth.uid() $$, '60 characters are fine');
select throws_ok($$ update public.profiles set dream_city = repeat('a', 61) where id = auth.uid() $$,
  '23514', 'dream_city_too_long', '61 are refused');
update public.profiles set dream_city = 'Lissabon' where id = auth.uid();

-- ------------------------------------------------- the recommended book: writing

select lives_ok($$ select public.set_recommended_book('{"title":"Die Mitternachtsbibliothek","author":"Matt Haig","cover":"books/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.jpg","isbn":"978-3-426-30900-8","blurb":"Zwischen Leben und Tod.","note":"  Hat mich getröstet.  "}') $$,
  'one book with a sentence is saved');
select is((select title || '|' || author || '|' || cover || '|' || isbn || '|' || blurb || '|' || note
             from public.recommended_books where profile_id = :'lena_id'),
  'Die Mitternachtsbibliothek|Matt Haig|books/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.jpg|9783426309008|Zwischen Leben und Tod.|Hat mich getröstet.',
  '… trimmed, the ISBN digits only');
select lives_ok($$ select public.set_recommended_book('{"title":"Die Mitternachtsbibliothek","author":"Matt Haig","note":"Lies sie im Winter."}') $$,
  'the same book with only a new sentence');
select is((select cover || '|' || isbn || '|' || note from public.recommended_books where profile_id = :'lena_id'),
  'books/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.jpg|9783426309008|Lies sie im Winter.',
  '… keeps its cover and ISBN');
select lives_ok($$ select public.set_recommended_book('{"title":"Emma","author":"Jane Austen"}') $$,
  'a book from her Lieblingsbücher, picked again without a cover');
select is((select cover || '|' || isbn || '|' || blurb || '|' || coalesce(note, '-') from public.recommended_books where profile_id = :'lena_id'),
  'books/0123456789abcdef0123456789abcdef.jpg|9783423142137|Eine Heiratsvermittlerin.|-',
  '… takes the cover, ISBN and Klappentext she already has for it, and no old sentence');
select is((select count(*)::int from public.recommended_books), 1, 'she has one row, the other book replaced it');

select throws_ok($$ select public.set_recommended_book(jsonb_build_object('title', 'Emma', 'note', repeat('x', 201))) $$,
  '23514', null, 'a sentence of 201 characters is refused');
select lives_ok($$ select public.set_recommended_book(jsonb_build_object('title', 'Emma', 'author', 'Jane Austen', 'note', repeat('x', 200))) $$,
  '200 are fine');
select throws_ok($$ select public.set_recommended_book(jsonb_build_object('title', repeat('t', 201))) $$,
  '23514', null, 'a title over 200 characters is refused');
select throws_ok($$ select public.set_recommended_book('{"title":"Emma","cover":"https://example.com/c.jpg"}') $$,
  '23514', null, 'a cover that is no path in our bucket is refused');
select throws_ok($$ select public.set_recommended_book('{"title":"Emma","isbn":"123"}') $$,
  '23514', null, 'an ISBN that is none is refused');
select throws_ok($$ select public.set_recommended_book('[]') $$, '23514', 'recommend_item_invalid', 'a list is no book');
select is((select title from public.recommended_books where profile_id = :'lena_id'), 'Emma', 'a refused write leaves the book as it was');

select throws_ok($$ insert into public.recommended_books (profile_id, title) values (auth.uid(), 'Direkt') $$,
  '42501', null, 'the table is not written to directly');
select throws_ok($$ update public.recommended_books set note = 'direkt' $$, '42501', null, '… not updated either');
select throws_ok($$ delete from public.recommended_books $$, '42501', null, '… and not deleted from');
select is((select count(*)::int from public.recommended_books), 1, 'she reads her own row');

reset role;
select tests.act_as(:'mia_id');
select is((select count(*)::int from public.recommended_books), 0, 'another member reads no row of it (RLS)');
select lives_ok($$ select public.set_recommended_book(null) $$, 'clearing with nothing is fine when there is nothing');
select lives_ok($$ select public.set_recommended_book('{"title":"Sophies Welt","author":"Jostein Gaarder"}') $$, 'Mia picks a book without a sentence');
reset role;
select ok(not has_function_privilege('anon', 'public.set_recommended_book(jsonb)', 'execute'), 'a visitor writes nothing');

-- ------------------------------------------------------------------ who reads

select tests.act_as(:'mia_id');
select is((select dream_city from public.member_profile(:'lena_id')), 'Lissabon', 'a member with a complete profile reads her dream city');
select is((select recommended_book ->> 'title' from public.member_profile(:'lena_id')), 'Emma', '… and her book');
select is((select recommended_book ->> 'cover' from public.member_profile(:'lena_id')), 'books/0123456789abcdef0123456789abcdef.jpg', '… with its cover');
select is((select recommended_book ->> 'note' from public.member_profile(:'mia_id')), null, 'a book without a sentence has none');
select is((select dream_city from public.member_profile(:'mia_id')), null, 'a member who told no city reads as null');

reset role;
select tests.act_as(:'ida_id');
select is((select count(*)::int from public.member_profile(:'lena_id')), 0,
  'a member whose own profile is unfinished reads nobody (the gate is as before)');

reset role;
select tests.act_as(:'nina_id');
select is((select admin_member ->> 'dream_city' from public.admin_member(:'lena_id') as admin_member), 'Lissabon',
  'the Orga reads the city in admin_member()');
select is((select admin_member -> 'recommended_book' ->> 'title' from public.admin_member(:'lena_id') as admin_member), 'Emma',
  '… and the book');

-- --------------------------------------------------------------------- export

reset role;
select tests.act_as(:'lena_id');
select is((public.export_my_data() -> 'profile' ->> 'dream_city'), 'Lissabon', 'the export carries the dream city');
select is((public.export_my_data() -> 'recommended_book' ->> 'isbn'), '9783423142137', '… and the recommended book');
select ok((public.export_my_data() -> 'profile' ?& array['name', 'job', 'pets', 'sub_count', 'reading_formats', 'city2', 'lat2', 'lng2'])
          and (public.export_my_data() ?& array['account', 'books', 'autobuy_authors', 'screens', 'weekends', 'connections',
                                              'conversations', 'blocks', 'notification_prefs', 'feed_posts', 'feed_book_joins']),
  '… and keeps everything it carried before');

-- ------------------------------------------------------------ not a matching input

reset role;
select is((select version from public.matching_cache_state), :'cache_version'::bigint,
  'neither field moved the matching cache (the book and city are no input to a match)');

select * from finish();
rollback;
