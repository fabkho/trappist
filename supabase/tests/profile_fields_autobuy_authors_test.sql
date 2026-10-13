-- Auto-Buy-Autor:innen (test round 8): the authors whose every book she buys unseen.
--   supabase test db
--
-- The list's rules (set_autobuy_authors: up to ten, no author twice, the key's shape, the name's length, atomic),
-- who reads it (her own rows by RLS and nobody else's, other members through member_profile() behind the
-- profile gate, the Orga through admin_member()), the export and the deletion, and matching: a shared author is
-- a reason (picked or typed, in any word order, whatever Open Library keys the entries carry), spelled the way Open
-- Library has the author, at most two of the kind, rarity-weighted, counts only when both have a list, leaves out the
-- book-derived author reason for the same author, and changes nothing for members without a list. Fixtures live in „Autorstadt“ with made-up names, far from the seed.

begin;
select plan(49);

create schema if not exists tests;

insert into public.invite_codes (code, label, max_uses) values ('R8AUTHORS', 'r8 authors tests', 50);

create or replace function tests.signup(p_email text, p_name text)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          p_email, jsonb_build_object('terms_accepted', true, 'invite_code', 'R8AUTHORS', 'name', p_name),
          now(), now(), now());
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

-- A complete member with a book and a genre word of her own (nobody shares them by accident).
create or replace function tests.member(p_name text, p_complete boolean default true)
returns uuid language plpgsql as $$
declare v_id uuid;
begin
  v_id := tests.signup(lower(p_name) || '-' || gen_random_uuid() || '@example.com', p_name);
  update public.profiles
     set birth_date = '1990-06-15', city = 'Autorstadt', lat = 54.09, lng = 13.38,
         genres = array['andere'], genre_other = 'Wort von ' || p_name
   where id = v_id;
  insert into public.books (profile_id, kind, position, title) values (v_id, 'top', 1, 'Eigenes Buch von ' || p_name);
  if p_complete then
    update public.profiles set completed_at = now() where id = v_id;
  end if;
  return v_id;
end;
$$;

create or replace function tests.authors(p_id uuid, p_items jsonb)
returns void language plpgsql as $$
begin
  perform tests.act_as(p_id);
  perform public.set_autobuy_authors(p_items);
  reset role;
end;
$$;

select tests.member('Lena') as lena \gset
select tests.member('Mia') as mia \gset
select tests.member('Ida', false) as ida \gset
select tests.member('Nina') as nina \gset
update public.accounts set role = 'admin' where id = :'nina';

-- ------------------------------------------------------------------ the list

reset role;
select tests.act_as(:'lena');

select lives_ok($$ select public.set_autobuy_authors('[{"name": "Rebecca Yarros", "ol_key": "OL7825177A", "top_work": "Iron Flame"},
                                                       {"name": "Lotta Petersen"}]') $$,
  'a picked author and one typed as it is');
select is((select jsonb_agg(jsonb_build_object('n', name, 'k', ol_key, 'w', top_work, 'p', position) order by position)
             from public.autobuy_authors where profile_id = auth.uid()),
  '[{"n": "Rebecca Yarros", "k": "OL7825177A", "w": "Iron Flame", "p": 1}, {"n": "Lotta Petersen", "k": null, "w": null, "p": 2}]'::jsonb,
  'stored in her order, the typed one without key and work');
select lives_ok($$ select public.set_autobuy_authors('[{"name": " Sebastian Fitzek ", "ol_key": "", "top_work": " "}]') $$,
  'a new list replaces the old one; blanks are none');
select is((select jsonb_agg(jsonb_build_object('n', name, 'k', ol_key, 'w', top_work)) from public.autobuy_authors where profile_id = auth.uid()),
  '[{"n": "Sebastian Fitzek", "k": null, "w": null}]'::jsonb, 'trimmed, an empty key and work are null');

select throws_ok($$ select public.set_autobuy_authors('[{"name": "A. Eins"}, {"name": "A. Zwei"}, {"name": "A. Drei"}, {"name": "A. Vier"},
  {"name": "A. Fünf"}, {"name": "A. Sechs"}, {"name": "A. Sieben"}, {"name": "A. Acht"}, {"name": "A. Neun"}, {"name": "A. Zehn"},
  {"name": "A. Elf"}]') $$, '23514', 'autobuy_too_many', 'at most ten');
select lives_ok($$ select public.set_autobuy_authors('[{"name": "A. Eins"}, {"name": "A. Zwei"}, {"name": "A. Drei"}, {"name": "A. Vier"},
  {"name": "A. Fünf"}, {"name": "A. Sechs"}, {"name": "A. Sieben"}, {"name": "A. Acht"}, {"name": "A. Neun"}, {"name": "A. Zehn"}]') $$,
  'ten are fine');
select is((select count(*)::int from public.autobuy_authors where profile_id = auth.uid()), 10, 'ten stand there');
select throws_ok($$ select public.set_autobuy_authors('[{"name": "Colleen Hoover"}, {"name": "Hoover, Colleen"}]') $$,
  '23514', 'autobuy_duplicate', 'the same name in another word order is the same author');
select throws_ok($$ select public.set_autobuy_authors('[{"name": "Colleen Hoover", "ol_key": "OL7315784A"}, {"name": "C. Hoover", "ol_key": "OL7315784A"}]') $$,
  '23514', 'autobuy_duplicate', 'the same key twice is the same author');
select throws_ok($$ select public.set_autobuy_authors('[{"name": "Colleen Hoover", "ol_key": "7315784"}]') $$,
  '23514', null, 'a key that is not an Open Library author key is refused');
select throws_ok($$ select public.set_autobuy_authors('[{"name": "   "}]') $$, '23514', null, 'a blank name is refused');
select throws_ok(format('select public.set_autobuy_authors(%L)', jsonb_build_array(jsonb_build_object('name', repeat('x', 121)))::text),
  '23514', null, 'a name of at most 120 characters');
select throws_ok($$ select public.set_autobuy_authors('{"name": "X"}') $$, '23514', 'autobuy_items_invalid', 'a list, not an object');
select throws_ok($$ select public.set_autobuy_authors('["X"]') $$, '23514', 'autobuy_items_invalid', 'a list of objects');
select is((select count(*)::int from public.autobuy_authors where profile_id = auth.uid()), 10,
  'a refused write leaves the old list as it was');
select lives_ok($$ select public.set_autobuy_authors('[]') $$, 'an empty list is allowed');
select is((select count(*)::int from public.autobuy_authors where profile_id = auth.uid()), 0, '… and clears');
select lives_ok($$ select public.set_autobuy_authors('[{"name": "Rebecca Yarros", "ol_key": "OL7825177A", "top_work": "Iron Flame"},
                                                       {"name": "Lotta Petersen"}]') $$, 'set again for the rest');

reset role;
select set_config('request.jwt.claims', '{}', true);
select throws_ok($$ select public.set_autobuy_authors('[]') $$, '42501', null, 'without a session the function refuses (no auth.uid())');

-- -------------------------------------------------------------------- RLS

reset role;
select tests.act_as(:'mia');
select is((select count(*)::int from public.autobuy_authors), 0, 'another member selects none of her rows');
select throws_ok($$ insert into public.autobuy_authors (profile_id, position, name) values (auth.uid(), 1, 'X') $$, '42501', null,
  'nobody inserts directly');
select throws_ok(format($$ update public.autobuy_authors set name = 'X' where profile_id = %L $$, :'lena'), '42501', null, 'nobody updates directly');
select throws_ok(format($$ delete from public.autobuy_authors where profile_id = %L $$, :'lena'), '42501', null, 'nobody deletes directly');
select is((select jsonb_array_length(autobuy_authors) from public.member_profile(:'lena')), 2,
  'a member who may see her reads the list through member_profile()');
select is((select autobuy_authors -> 0 ->> 'name' from public.member_profile(:'lena')), 'Rebecca Yarros', '… in her order');
reset role;
select tests.act_as(:'lena');
select is((select count(*)::int from public.autobuy_authors), 2, 'she selects her own rows');

reset role;
select tests.act_as(:'ida');
select is((select count(*)::int from public.member_profile(:'lena')), 0, 'a member whose own profile is unfinished reads nobody');

reset role;
select tests.act_as(:'nina');
select is((select jsonb_array_length(a -> 'autobuy_authors') from public.admin_member(:'lena') a), 2, 'the Orga reads them in admin_member()');

-- ---------------------------------------------------------------------- export

reset role;
select tests.act_as(:'lena');
select is((select public.export_my_data() -> 'autobuy_authors' -> 1 ->> 'name'), 'Lotta Petersen', 'the export carries the authors');
select is((select public.export_my_data() -> 'autobuy_authors' -> 0 ->> 'ol_key'), 'OL7825177A', '… with the Open Library key');

-- ------------------------------------------------------------------- matching

reset role;
-- Lena: Yarros (picked), Petersen (typed). Mia: Yarros typed in the other word order, another one of her own.
select tests.authors(:'mia', '[{"name": "Yarros, Rebecca"}, {"name": "Colleen Hoover", "ol_key": "OL7315784A"}]');
reset role;
select tests.act_as(:'lena');
select is((select coalesce(jsonb_agg(r), '[]'::jsonb) from jsonb_array_elements(public.shared_with(:'mia')) r where r ->> 'kind' in ('autobuy', 'author')), '[{"kind": "autobuy", "name": "Rebecca Yarros"}]'::jsonb,
  'a shared author is a reason: a typed name in the other word order meets the picked one');

reset role;
select tests.member('Nora') as nora \gset
select tests.authors(:'nora', '[{"name": "Rebecca Yarros", "ol_key": "OL7825177A"}]');
reset role;
select tests.act_as(:'lena');
select is((select coalesce(jsonb_agg(r), '[]'::jsonb) from jsonb_array_elements(public.shared_with(:'nora')) r where r ->> 'kind' in ('autobuy', 'author')), '[{"kind": "autobuy", "name": "Rebecca Yarros"}]'::jsonb, 'two picked ones with the same key');

reset role;
select tests.member('Olga') as olga \gset
select tests.authors(:'olga', '[{"name": "Rebecca Yarros", "ol_key": "OL9999999A"}]');
reset role;
select tests.act_as(:'lena');
select is((select coalesce(jsonb_agg(r), '[]'::jsonb) from jsonb_array_elements(public.shared_with(:'olga')) r where r ->> 'kind' in ('autobuy', 'author')), '[{"kind": "autobuy", "name": "Rebecca Yarros"}]'::jsonb,
  'two picked entries of one name meet whatever their Open Library keys are (Open Library has several records of an author)');

-- The reason spells the author the way Open Library does, not the way the viewer typed her.
reset role;
select tests.act_as(:'mia');
select is((select r ->> 'name' from jsonb_array_elements(public.shared_with(:'lena')) r where r ->> 'kind' = 'autobuy'), 'Rebecca Yarros',
  'the viewer typed „Yarros, Rebecca“, the reason says the picked spelling');
reset role;
select tests.act_as(:'lena');

reset role;
select tests.member('Pia') as pia \gset
select tests.authors(:'pia', '[{"name": "Jane Austen"}]');
reset role;
select tests.act_as(:'lena');
select is((select coalesce(jsonb_agg(r), '[]'::jsonb) from jsonb_array_elements(public.shared_with(:'pia')) r where r ->> 'kind' in ('autobuy', 'author')), '[]'::jsonb, 'no shared author, nothing said');

reset role;
select tests.member('Rita') as rita \gset
reset role;
select tests.act_as(:'lena');
select is((select coalesce(jsonb_agg(r), '[]'::jsonb) from jsonb_array_elements(public.shared_with(:'rita')) r where r ->> 'kind' in ('autobuy', 'author')), '[]'::jsonb, 'one without a list says nothing (empty is unknown, not different)');

-- The book-derived author reason is left out for an author they share here, and kept for another.
reset role;
select tests.member('Sara') as sara \gset
select tests.member('Tina') as tina \gset
insert into public.books (profile_id, kind, position, title, author) values
  (:'lena', 'top', 2, 'Iron Flame Probe', 'Rebecca Yarros'), (:'lena', 'top', 3, 'Nebelbuch Probe', 'Nora Nebel'),
  (:'sara', 'top', 2, 'Fourth Wing Probe', 'Rebecca Yarros'), (:'sara', 'top', 3, 'Nebelwerk Probe', 'Nora Nebel'),
  (:'tina', 'top', 2, 'Fourth Wing Probe', 'Rebecca Yarros');
select tests.authors(:'sara', '[{"name": "Rebecca Yarros"}]');
reset role;
select tests.act_as(:'lena');
select is((select array_agg(r ->> 'kind' order by i) from jsonb_array_elements(public.shared_with(:'sara')) with ordinality t(r, i) where r ->> 'kind' in ('autobuy', 'author')), array['autobuy', 'author'],
  'the author of another book they share stays a reason, the same author as an auto-buy one is said once');
select is((select count(*)::int from jsonb_array_elements(public.shared_with(:'sara')) r where r ->> 'kind' = 'author' and r ->> 'name' like '%Yarros%'), 0,
  '… and the Yarros books do not say it a second time');
select is((select count(*)::int from jsonb_array_elements(public.shared_with(:'tina')) r where r ->> 'kind' = 'author' and r ->> 'name' like '%Yarros%'), 1,
  'without a shared auto-buy author the book-derived reason stays as it was');

-- A shared author counts for the suggestions' order: Mia (shares one) comes before a member who shares none.
reset role;
select tests.act_as(:'lena');
select ok((select min(ord) from (select row_number() over () ord, member_id from public.member_suggestions()) s where member_id = :'mia')
          < coalesce((select min(ord) from (select row_number() over () ord, member_id from public.member_suggestions()) s where member_id = :'pia'), 99),
  'a member who shares an auto-buy author is suggested before one who shares none');

-- At most two reasons of the kind: three shared authors say two lines.
reset role;
select tests.member('Ulla') as ulla \gset
select tests.member('Vera') as vera \gset
select tests.authors(:'ulla', '[{"name": "Alpha Autorin"}, {"name": "Beta Autor"}, {"name": "Gamma Autorin"}]');
select tests.authors(:'vera', '[{"name": "Gamma Autorin"}, {"name": "Beta Autor"}, {"name": "Alpha Autorin"}]');
select tests.act_as(:'ulla');
select is((select count(*)::int from jsonb_array_elements(public.shared_with(:'vera')) r where r ->> 'kind' = 'autobuy'), 2, 'three shared authors give two reasons');

-- Scores. Every fixture lives in one city and shares nothing but the author, so the pairs differ in the authors only.
reset role;
create or replace function tests.pair(p_a uuid, p_b uuid) returns double precision language sql as $$
  select (public.matching_compare((select s from public.matching_sides() s where s.id = p_a),
                                  (select s from public.matching_sides() s where s.id = p_b),
                                  public.matching_df(array(select s from public.matching_sides() s)),
                                  (select count(*)::int from public.matching_sides()))).score
$$;
select tests.member('Wanda') as wanda \gset
select tests.member('Xenia') as xenia \gset
select tests.member('Bo1') as bo1 \gset
select tests.member('Bo2') as bo2 \gset
select tests.member('Bo3') as bo3 \gset
select tests.member('Bo4') as bo4 \gset
select tests.member('Bo5') as bo5 \gset
select tests.authors(:'bo1', '[{"name": "Blockbuster Bestseller"}]');
select tests.authors(:'bo2', '[{"name": "Blockbuster Bestseller"}]');
select tests.authors(:'bo3', '[{"name": "Blockbuster Bestseller"}]');
select tests.authors(:'bo4', '[{"name": "Blockbuster Bestseller"}]');
select tests.authors(:'bo5', '[{"name": "Blockbuster Bestseller"}]');
-- One pair, three lists: the author only they share (rare), a blockbuster author, another author each.
select tests.authors(:'wanda', '[{"name": "Nischen Lyrik"}]');
select tests.authors(:'xenia', '[{"name": "Nischen Lyrik"}]');
select tests.pair(:'wanda', :'xenia') as s_niche \gset
select tests.authors(:'wanda', '[{"name": "Blockbuster Bestseller"}]');
select tests.authors(:'xenia', '[{"name": "Blockbuster Bestseller"}]');
select tests.pair(:'wanda', :'xenia') as s_block \gset
select tests.authors(:'xenia', '[{"name": "Anderer Autor"}]');
select tests.pair(:'wanda', :'xenia') as s_other \gset
select ok(:'s_niche'::float8 > :'s_block'::float8, 'a niche author two members share says more than a blockbuster author seven share');
select ok(:'s_block'::float8 > :'s_other'::float8, 'a shared author raises the score');
-- A list on one side only: Pia has one, Rita none; taking Pia's list away changes nothing.
select tests.pair(:'rita', :'pia') as s_one \gset
delete from public.autobuy_authors where profile_id = :'pia';
select ok(abs(tests.pair(:'rita', :'pia') - :'s_one'::float8) < 1e-9, 'a list on one side only changes nothing: empty is unknown');

-- A member the caller may not see shows no list through member_profile(): blocked, banned, hidden.
select tests.member('Bea') as bea \gset
select tests.member('Cleo') as cleo \gset
select tests.member('Dora') as dora \gset
select tests.authors(:'bea', '[{"name": "Alpha Autorin"}]');
select tests.authors(:'cleo', '[{"name": "Alpha Autorin"}]');
select tests.authors(:'dora', '[{"name": "Alpha Autorin"}]');
select tests.act_as(:'mia');
select is((select count(*)::int from public.member_profile(:'bea')), 1, 'a visible member shows her list');
reset role;
select set_config('request.jwt.claims', '', true);
insert into public.blocks (blocker_id, blocked_id) values (:'mia', :'bea');
update public.accounts set banned_at = now() where id = :'cleo';
update public.accounts set role = 'admin', hidden = true where id = :'dora';
select tests.act_as(:'mia');
select is((select count(*)::int from public.member_profile(:'bea')), 0, 'a blocked member shows nothing');
select is((select count(*)::int from public.member_profile(:'cleo')), 0, 'a banned member shows nothing');
select is((select count(*)::int from public.member_profile(:'dora')), 0, 'a hidden member shows nothing');
reset role;

-- ---------------------------------------------------------------- deletion

reset role;
delete from auth.users where id = :'nora';
select is((select count(*)::int from public.autobuy_authors where profile_id = :'nora'), 0, 'her authors go with her account');

select * from finish();
rollback;
