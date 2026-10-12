-- "Mehr über dich": the optional profile fields (spec 4.2, 4.5):
--   supabase test db
--
-- Each field's rules (limits, keys, the one-emoji rule, her own word with
-- "andere"), the SuB-Leichen as a third book list, the two handles (normalised
-- Instagram, a short Goodreads/READO name) and who reads what: the public
-- fields through the profile gate like every other field, the handles only
-- for herself, a member she is connected with (and not after a block) and the
-- Orga. Export and deletion cover all of it.

begin;
select plan(60);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('MORE', 'more tests', 10);

create or replace function tests.signup(p_email text, p_name text)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          p_email, jsonb_build_object('terms_accepted', true, 'invite_code', 'MORE', 'name', p_name),
          now(), now(), now());
  return v_id;
end;
$$;

-- Complete, the way the wizard leaves a profile; no weekend needed any more.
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

select tests.signup('more-lena@example.com', 'Lena') as lena_id \gset
select tests.signup('more-mia@example.com', 'Mia') as mia_id \gset
select tests.signup('more-olga@example.com', 'Olga') as olga_id \gset
select tests.signup('more-ida@example.com', 'Ida') as ida_id \gset
select tests.signup('more-nina@example.com', 'Nina') as nina_id \gset
select tests.complete(:'lena_id');
select tests.complete(:'mia_id');
select tests.complete(:'olga_id');
-- Ida stays in the wizard.
update public.accounts set role = 'admin' where id = :'nina_id';

-- --------------------------------------------------------- the public fields

select tests.act_as(:'lena_id');

select throws_ok($$ update public.profiles set top_screens = array['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K'] where id = auth.uid() $$,
  '23514', null, 'at most ten series and films (the old text array; the rows are public.screens)');
select throws_ok(format($$ update public.profiles set top_screens = array[%L] where id = auth.uid() $$, repeat('x', 121)),
  '23514', null, 'a title of at most 120 characters');
select throws_ok($$ update public.profiles set top_screens = array['Fleabag', 'Fleabag'] where id = auth.uid() $$,
  '23514', null, 'no title twice');
update public.profiles set top_screens = array['  Fleabag ', '', '  ', 'Arcane'] where id = auth.uid();
select is((select top_screens from public.profiles where id = auth.uid()), array['Fleabag', 'Arcane'],
  'titles are trimmed and blank ones dropped');
update public.profiles set top_screens = array['', ' '] where id = auth.uid();
select is((select top_screens from public.profiles where id = auth.uid()), null::text[],
  'an empty list is "not given"');
update public.profiles set top_screens = array['Fleabag', 'Arcane', 'Normal People'] where id = auth.uid();

select throws_ok($$ update public.profiles set reading_language = 'fr' where id = auth.uid() $$,
  '23514', null, 'the reading language is one of three');
select lives_ok($$ update public.profiles set reading_language = 'mixed' where id = auth.uid() $$,
  'gemischt is one of them');

select lives_ok($$ update public.profiles set drinks = array['kaffee', 'tee', 'matcha', 'red-bull'] where id = auth.uid() $$,
  'every drink is allowed, no upper bound');
select throws_ok($$ update public.profiles set drinks = array['wein'] where id = auth.uid() $$,
  '23514', null, 'only known drinks');
select throws_ok($$ update public.profiles set drinks = array['tee', 'tee'] where id = auth.uid() $$,
  '23514', null, 'no drink twice');
select throws_ok($$ update public.profiles set drinks = array['andere'] where id = auth.uid() $$,
  '23514', null, '"Andere" needs her own word');
select lives_ok($$ update public.profiles set drinks = array['kaffee', 'andere'], drink_other = ' Chai ' where id = auth.uid() $$,
  'with it, it is kept');
select is((select drink_other from public.profiles where id = auth.uid()), 'Chai', 'trimmed');
update public.profiles set drinks = array['kaffee'] where id = auth.uid();
select is((select drink_other from public.profiles where id = auth.uid()), null, 'dropping "Andere" drops the word');
select throws_ok(format($$ update public.profiles set drinks = array['andere'], drink_other = %L where id = auth.uid() $$, repeat('x', 41)),
  '23514', null, 'her drink in at most 40 characters');

select throws_ok($$ update public.profiles set emojis = array['📚', 'a'] where id = auth.uid() $$,
  '23514', null, 'a letter is no emoji');
select throws_ok($$ update public.profiles set emojis = array['📚📚'] where id = auth.uid() $$,
  '23514', null, 'two emojis are not one');
select throws_ok($$ update public.profiles set emojis = array['📚', '☕', '🌿', '✨'] where id = auth.uid() $$,
  '23514', null, 'at most three emojis');
select throws_ok($$ update public.profiles set emojis = array['📚', '📚'] where id = auth.uid() $$,
  '23514', null, 'no emoji twice');
select lives_ok($$ update public.profiles set emojis = array['👩🏽‍💻', '🇩🇪', '1️⃣'] where id = auth.uid() $$,
  'a ZWJ sequence with a skin tone, a flag and a keycap are one emoji each');

select lives_ok($$ update public.profiles set hobbies = array['laufen', 'yoga', 'wandern', 'radfahren', 'schwimmen', 'kochen', 'backen', 'reisen', 'handarbeit', 'musik', 'fotografie', 'garten', 'malen', 'tanzen'] where id = auth.uid() $$,
  'every hobby is allowed, no upper bound');
select throws_ok($$ update public.profiles set hobbies = array['golf'] where id = auth.uid() $$,
  '23514', null, 'only known hobbies');
select lives_ok($$ update public.profiles set hobbies = array['yoga', 'andere'], hobby_other = 'Podcasts' where id = auth.uid() $$,
  'a hobby of her own with "Andere"');

select lives_ok($$ update public.profiles set wizard_step = 'more' where id = auth.uid() $$,
  'the wizard knows the step "more"');

-- -------------------------------------------------------------- SuB-Leichen

select throws_ok($$ select public.set_books('sub', (select jsonb_agg(jsonb_build_object('title', 'S' || n)) from generate_series(1, 11) n)) $$,
  'books_too_many', 'at most ten SuB-Leichen');
select lives_ok($$ select public.set_books('sub', '[{"title":"Krieg und Frieden","author":"Tolstoi"},{"title":"Ulysses"}]') $$,
  'a third list of books, like the others');
select is((select count(*)::int from public.books where profile_id = auth.uid() and kind = 'sub'), 2, 'stored in order');

-- ------------------------------------------------------------------ handles

select results_eq($$ select instagram, goodreads from public.set_handles('  @Lena.Liest ', ' Lena B. ') $$,
  $$ values ('lena.liest'::text, 'Lena B.'::text) $$,
  'the Instagram handle is normalised (no @, lower case), the other trimmed');
select results_eq($$ select instagram from public.set_handles('https://www.instagram.com/lena_liest/?igsh=xyz', 'Lena B.') $$,
  $$ values ('lena_liest'::text) $$,
  'a pasted profile link becomes the handle');
select throws_ok($$ select public.set_handles('lena liest', null) $$,
  'instagram_invalid', 'a space is no handle');
select throws_ok($$ select public.set_handles('.lena', null) $$,
  'instagram_invalid', 'nor a leading dot');
select throws_ok(format($$ select public.set_handles(null, %L) $$, repeat('x', 41)),
  'goodreads_too_long', 'the Goodreads/READO name has at most 40 characters');
-- Or the link to her profile there (20270210120000_goodreads_links.sql): kept as given, trimmed.
select results_eq($$ select goodreads from public.set_handles('lena_liest', '  https://www.goodreads.com/user/show/12345678-lena-liest-sehr-gerne-und-viel  ') $$,
  $$ values ('https://www.goodreads.com/user/show/12345678-lena-liest-sehr-gerne-und-viel'::text) $$,
  'a Goodreads profile link longer than a name is kept as given');
select throws_ok($$ select public.set_handles('lena_liest', 'reado.app/de/profile/lena_liest') $$,
  'goodreads_link_invalid', 'a READO link belongs to the READO field (20270308120000_profile_job_birthday_links.sql)');
select throws_ok($$ select public.set_handles(null, 'https://example.com/lena') $$,
  'goodreads_link_invalid', 'a link elsewhere is refused');
select throws_ok($$ select public.set_handles(null, 'https://goodreads.com.evil.example/x') $$,
  'goodreads_link_invalid', 'so is a host that only starts like Goodreads');
select throws_ok($$ select public.set_handles(null, 'goodreads.com/user/show/1 lena') $$,
  'goodreads_link_invalid', 'a link has no blanks');
select throws_ok(format($$ select public.set_handles(null, %L) $$, 'https://goodreads.com/' || repeat('x', 180)),
  'goodreads_link_invalid', 'a link has at most 200 characters');
select results_eq($$ select public.goodreads_problem('Lena B.'), public.goodreads_problem('http://m.goodreads.com/lena'),
                            public.goodreads_problem('readobooks fan') $$,
  $$ values (null::text, null::text, null::text) $$,
  'a name, a mobile link, and a name that only begins like READO are fine');
select public.set_handles('lena_liest', 'Lena B.');
select throws_ok($$ select * from public.profile_handles $$,
  '42501', null, 'nobody reads the handles table directly');
select results_eq($$ select instagram, goodreads from public.member_handles(auth.uid()) $$,
  $$ values ('lena_liest'::text, 'Lena B.'::text) $$,
  'she reads her own');
reset role;
select throws_ok($$ insert into public.profile_handles (profile_id, goodreads) values (gen_random_uuid(), 'https://evil.example') $$,
  '23514', null, 'the table itself holds no other link');

-- --------------------------------------------------------- who reads what

select tests.act_as(:'mia_id');
select results_eq(format($$ select top_screens, reading_language, emojis from public.profiles where id = %L $$, :'lena_id'),
  $$ values (array['Fleabag', 'Arcane', 'Normal People'], 'mixed'::text, array['👩🏽‍💻', '🇩🇪', '1️⃣']) $$,
  'a complete member reads the public fields through the gate');
select results_eq(format($$ select emojis, jsonb_array_length(sub_books), hobby_other from public.member_profile(%L) $$, :'lena_id'),
  $$ values (array['👩🏽‍💻', '🇩🇪', '1️⃣'], 2, 'Podcasts'::text) $$,
  'and the sheet carries them, the SuB-Leichen too');
select is((select count(*)::int from public.member_handles(:'lena_id')), 0,
  'not connected: no handles');
reset role;

select tests.act_as(:'ida_id');
select is((select count(*)::int from public.profiles where id = :'lena_id'), 0,
  'a member still in the wizard sees nobody''s fields');
select is((select count(*)::int from public.member_handles(:'lena_id')), 0, 'nor handles');
reset role;

-- Lena and Mia connect.
insert into public.connections (requester_id, addressee_id, status, responded_at)
values (:'lena_id', :'mia_id', 'accepted', now());

select tests.act_as(:'mia_id');
select results_eq(format($$ select instagram, goodreads from public.member_handles(%L) $$, :'lena_id'),
  $$ values ('lena_liest'::text, 'Lena B.'::text) $$,
  'connected: she sees Lena''s Instagram and Goodreads/READO');
select throws_ok(format($$ select * from public.profile_handles where profile_id = %L $$, :'lena_id'),
  '42501', null, 'still never from the table');
reset role;

select tests.act_as(:'olga_id');
select is((select count(*)::int from public.member_handles(:'lena_id')), 0,
  'a complete member who is not connected does not');
reset role;

-- A pending request is no connection.
insert into public.connections (requester_id, addressee_id, status) values (:'olga_id', :'lena_id', 'pending');
select tests.act_as(:'olga_id');
select is((select count(*)::int from public.member_handles(:'lena_id')), 0, 'nor one who only asked');
reset role;

-- The Orga.
select tests.act_as(:'nina_id');
select results_eq(format($$ select public.admin_member(%L) ->> 'instagram', public.admin_member(%L) -> 'emojis' ->> 0,
                                  jsonb_array_length(public.admin_member(%L) -> 'sub_books') $$,
                         :'lena_id', :'lena_id', :'lena_id'),
  $$ values ('lena_liest'::text, '👩🏽‍💻'::text, 2) $$,
  'the Orga sees the fields and the handles on the member page');
reset role;

-- A block ends it, both ways.
insert into public.blocks (blocker_id, blocked_id) values (:'lena_id', :'mia_id');
select tests.act_as(:'mia_id');
select is((select count(*)::int from public.member_handles(:'lena_id')), 0, 'after a block the handles are gone');
select is((select count(*)::int from public.member_profile(:'lena_id')), 0, 'and so is the sheet');
reset role;
select tests.act_as(:'lena_id');
select is((select count(*)::int from public.member_handles(:'mia_id')), 0, 'for the blocker too');
reset role;
delete from public.blocks where blocker_id = :'lena_id';

-- Removing them: both blank.
select tests.act_as(:'lena_id');
select results_eq($$ select instagram, goodreads from public.set_handles(' ', '') $$,
  $$ values (null::text, null::text) $$, 'both blank removes them');
select is((select count(*)::int from public.member_handles(auth.uid())), 0, 'nothing left');
select public.set_handles('lena_liest', 'Lena B.');

-- --------------------------------------------------------------- export

select results_eq($$ select (public.export_my_data() -> 'profile' -> 'emojis') ->> 1,
                            public.export_my_data() -> 'handles' ->> 'instagram',
                            (select count(*)::int from jsonb_array_elements(public.export_my_data() -> 'books') b
                              where b ->> 'kind' = 'sub') $$,
  $$ values ('🇩🇪'::text, 'lena_liest'::text, 2) $$,
  'her export has the fields, the handles and the SuB-Leichen');
reset role;

-- -------------------------------------------------------------- deletion

delete from auth.users where id = :'lena_id';
select is((select count(*)::int from public.profile_handles where profile_id = :'lena_id'), 0,
  'deleting her account takes the handles along');
select is((select count(*)::int from public.books where profile_id = :'lena_id'), 0, 'and the SuB-Leichen');

select * from finish();
rollback;
