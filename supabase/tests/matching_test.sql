-- What two members share (docs/matching/decision.md; 20270202120000_matching.sql):
--   supabase test db
--
-- shared_with(id) gives the reasons between the caller and one member she can
-- see, as data, strongest first (at most four, plus at most one spark);
-- member_suggestions() her top six with the same reasons. Covered: every kind
-- of reason (titles folded, the author as the bridge across languages, near in
-- steps of 5 km), the order, symmetry, every exclusion (connected, asked either
-- way, declined, blocked either way, banned, the host, the hidden admin, an
-- unfinished profile, the opt-out, nothing but Gesprächsstoff), the opt-out
-- switch and its place in the export, and privacy (never birth date, handles,
-- phone; no number). The fixtures live far from the seed (in „Probstadt“, at
-- Greifswald's coordinates, far from every seeded city) and use made-up titles,
-- so the seed cannot interfere.

begin;
select plan(73);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('MATCHING', 'matching tests', 50);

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

-- Volumes of their own (9001, 9002: far above the real ones), so the reasons can be told by number, and a
-- weekend with a title of its own (owner's round r10: no number at all).
insert into public.weekends (id, title, starts_on, ends_on, location, volume) values
  ('4a7c0000-0000-4000-8000-000000000001', 'Testwochenende am See', '2026-05-01', '2026-05-03', 'Probstadt', 9001),
  ('4a7c0000-0000-4000-8000-000000000002', 'Die Probe des Waldes', '2026-07-01', '2026-07-03', 'Probstadt', 9002);
insert into public.weekends (id, title, starts_on, ends_on, location) values
  ('4a7c0000-0000-4000-8000-000000000003', 'Weekend London', '2026-09-01', '2026-09-03', 'London');

-- A complete member in `p_city` with one book of her own and her own genre
-- word (so nobody shares them by accident); the tests add the rest.
create or replace function tests.member(
  p_name text, p_city text default 'Probstadt', p_lat double precision default 54.09,
  p_lng double precision default 13.38, p_complete boolean default true)
returns uuid language plpgsql as $$
declare v_id uuid;
begin
  v_id := tests.signup(lower(p_name) || '-' || gen_random_uuid() || '@example.com',
                       jsonb_build_object('name', p_name, 'invite_code', 'MATCHING'));
  update public.profiles
     set birth_date = '1990-06-15', city = p_city, lat = p_lat, lng = p_lng,
         genres = array['andere'], genre_other = 'Wort von ' || p_name
   where id = v_id;
  insert into public.books (profile_id, kind, position, title) values (v_id, 'top', 1, 'Eigenes Buch von ' || p_name);
  if p_complete then
    update public.profiles set completed_at = now() where id = v_id;
  end if;
  return v_id;
end;
$$;

create or replace function tests.book(p_id uuid, p_kind text, p_position integer, p_title text, p_author text default null)
returns void language sql as $$
  insert into public.books (profile_id, kind, position, title, author) values (p_id, p_kind, p_position, p_title, p_author)
  on conflict (profile_id, kind, position) do update set title = excluded.title, author = excluded.author;
$$;

create or replace function tests.weekend(p_id uuid, p_n integer)
returns void language sql as $$
  insert into public.profile_weekends (profile_id, weekend_id)
  values (p_id, ('4a7c0000-0000-4000-8000-00000000000' || p_n)::uuid);
$$;

-- The order in which the reasons' kinds come.
create or replace function tests.kinds(p_reasons jsonb)
returns text[] language sql as $$
  select coalesce(array_agg(r ->> 'kind' order by i), '{}') from jsonb_array_elements(p_reasons) with ordinality t(r, i);
$$;

-- Ana is the member whose side most tests take.
select tests.member('Ana') as ana \gset
select tests.book(:'ana', 'top', 1, 'Die Glasperlen-Probe', 'Hedda Probe');
select tests.book(:'ana', 'top', 2, 'Pride and Prejudice', 'Jane Austen');
select tests.book(:'ana', 'top', 3, 'Nebelbuch', 'Nora Nebel');
select tests.book(:'ana', 'hate', 1, 'Fifty Shades of Test');
select tests.book(:'ana', 'sub', 1, 'Der Ziegelstein');
select tests.weekend(:'ana', 1);
select tests.weekend(:'ana', 2);
select tests.weekend(:'ana', 3);
update public.profiles
   set genre_other = 'Probelyrik', top_screens = array['Testserie'], hobbies = array['andere'], hobby_other = 'Probestricken',
       drinks = array['andere'], drink_other = 'Probetee', emojis = array['🧪'], reading_language = 'en',
       birth_date = '1991-03-04'
 where id = :'ana';
insert into public.profile_handles (profile_id, instagram, goodreads) values (:'ana', 'ana_insta_geheim', 'ana_gr_geheim');
insert into public.member_phones (profile_id, phone) values (:'ana', '+4915112345678');

-- Bea shares nearly everything with Ana, typed differently.
select tests.member('Bea') as bea \gset
select tests.book(:'bea', 'top', 1, 'GLASPERLEN PROBE!', 'Hedda Probe');
select tests.book(:'bea', 'top', 2, 'Emma', 'Austen, Jane');
select tests.book(:'bea', 'hate', 1, 'fifty shades of test');
select tests.book(:'bea', 'sub', 1, 'Ziegelstein');
select tests.weekend(:'bea', 1);
select tests.weekend(:'bea', 2);
select tests.weekend(:'bea', 3);
update public.profiles
   set genre_other = 'probelyrik', top_screens = array['testserie'], hobbies = array['andere'], hobby_other = 'probestricken',
       drinks = array['andere'], drink_other = 'PROBETEE', emojis = array['🧪'], reading_language = 'en', birth_date = '1988-12-24'
 where id = :'bea';
insert into public.profile_handles (profile_id, instagram, goodreads) values (:'bea', 'bea_insta_geheim', 'bea_gr_geheim');
insert into public.member_phones (profile_id, phone) values (:'bea', '+4917699887766');

-- One kind each, far away from Probstadt (no city, no distance).
-- The same author, another book.
select tests.member('Fay', 'Fernstadt', 48.57, 13.43) as fay \gset
select tests.book(:'fay', 'top', 2, 'Emma', 'Austen, Jane');
-- SuB and Gesprächsstoff.
select tests.member('Gil', 'Fernstadt', 48.57, 13.43) as gil \gset
select tests.book(:'gil', 'top', 2, 'Fifty Shades of Test');
select tests.book(:'gil', 'hate', 1, 'Nebelbuch');
select tests.book(:'gil', 'sub', 1, 'Pride & Prejudice');
-- Nothing but Gesprächsstoff.
select tests.member('Hana', 'Fernstadt', 48.57, 13.43) as hana \gset
select tests.book(:'hana', 'top', 2, 'Fifty Shades of Test');
-- "Mehr über dich".
select tests.member('Jo', 'Fernstadt', 48.57, 13.43) as jo \gset
update public.profiles
   set genre_other = 'Probelyrik', top_screens = array['Testserie'], hobbies = array['andere'], hobby_other = 'Probestricken',
       drinks = array['andere'], drink_other = 'Probetee', emojis = array['🧪'], reading_language = 'en'
 where id = :'jo';
-- Drinks and emojis.
select tests.member('Kim', 'Fernstadt', 48.57, 13.43) as kim \gset
update public.profiles set drinks = array['andere'], drink_other = 'probetee', emojis = array['🧪', '🌿'] where id = :'kim';
-- The same city only.
select tests.member('Lea') as lea \gset
-- ~30 km north.
select tests.member('Ivy', 'Nachbardorf', 54.36, 13.38) as ivy \gset

-- Each would be a fine suggestion for Ana (a weekend and the city) but for one thing.
select tests.member('Opt') as opt \gset
select tests.member('Wd') as wd \gset
select tests.member('Con') as con \gset
select tests.member('Req') as req \gset
select tests.member('Inc') as inc \gset
select tests.member('Dec') as dec \gset
select tests.member('Rej') as rej \gset
select tests.member('Blk') as blk \gset
select tests.member('Bkr') as bkr \gset
select tests.member('Ban') as ban \gset
select tests.member('Host') as host \gset
select tests.member('Hid') as hid \gset
select tests.member('Unf', p_complete => false) as unf \gset
select tests.weekend(id, 1) from unnest(array[:'opt', :'wd', :'con', :'req', :'inc', :'dec', :'rej', :'blk', :'bkr',
                                               :'ban', :'host', :'hid', :'unf']::uuid[]) id;

insert into public.connections (requester_id, addressee_id, status, responded_at, withdrawn_at) values
  (:'ana', :'con', 'accepted', now(), null),
  (:'ana', :'req', 'pending', null, null),
  (:'inc', :'ana', 'pending', null, null),
  (:'dec', :'ana', 'declined', now(), null),     -- Ana declined Dec
  (:'ana', :'rej', 'declined', now(), null),     -- Rej declined Ana; Ana sees `requested`
  (:'ana', :'wd', 'declined', now(), now());     -- Wd declined Ana, who withdrew: Ana sees `none`
insert into public.blocks (blocker_id, blocked_id) values (:'ana', :'blk'), (:'bkr', :'ana');
update public.accounts set banned_at = now() where id = :'ban';
update public.accounts set is_host = false where is_host;
update public.accounts set role = 'admin', is_host = true where id = :'host';
update public.accounts set role = 'admin', hidden = true where id = :'hid';

grant usage on schema tests to authenticated;

-- ------------------------------------------------------------------ helpers

select is(public.matching_fold('Die Glasperlen-Probe!'), 'glasperlen probe', 'a title folds case, punctuation and articles');
select is(public.matching_fold('Krähen auf der Straße'), 'krahen auf strasse', 'umlauts and ß fold');
select is(public.matching_fold('Pride & Prejudice'), public.matching_fold('Pride and Prejudice'), '„&“ is „and“');
select is(public.matching_author_key('Austen, Jane'), public.matching_author_key('jane AUSTEN'),
          'an author is the same however her name is written');

-- ---------------------------------------------------------------- privileges

select ok(not has_function_privilege('anon', 'public.shared_with(uuid)', 'execute'), 'a visitor cannot ask shared_with');
select ok(not has_function_privilege('anon', 'public.member_suggestions()', 'execute'), 'nor member_suggestions');
select ok(not has_function_privilege('anon', 'public.set_in_suggestions(boolean)', 'execute'), 'nor the opt-out');
select ok(not has_function_privilege('authenticated', 'public.matching_sides()', 'execute'),
          'members cannot read the sides around the gate');
select ok(not has_function_privilege('authenticated',
            'public.matching_compare(public.matching_side, public.matching_side, jsonb, integer)', 'execute'),
          'nor compare two members of their choice');

-- ------------------------------------------------------------------ reasons

select tests.act_as(:'ana');

select is(public.shared_with(:'bea'),
          jsonb_build_array(
            jsonb_build_object('kind', 'book', 'title', 'Die Glasperlen-Probe', 'author', 'Hedda Probe'),
            jsonb_build_object('kind', 'weekend', 'volumes', jsonb_build_array(9001, 9002),
                               'names', jsonb_build_array('Volume 9001', 'Volume 9002', 'Weekend London')),
            jsonb_build_object('kind', 'dislike', 'title', 'Fifty Shades of Test'),
            jsonb_build_object('kind', 'sub', 'title', 'Der Ziegelstein')),
          'Ana and Bea: the folded book first, their weekends (the numbers ascending with the titled one beside them, and no number for it), the dislike, the SuB; at most four');
select is(public.shared_with(:'fay'), '[{"kind": "author", "name": "Jane Austen"}]'::jsonb,
          '„Pride and Prejudice“ and „Emma“ meet through their author, in Ana''s spelling');
select is(public.shared_with(:'gil'),
          '[{"kind": "sub_love", "title": "Pride and Prejudice", "loves": "you"},
            {"kind": "spark", "title": "Fifty Shades of Test", "loves": "her"}]'::jsonb,
          'her SuB holds Ana''s favourite; one Gesprächsstoff, at the end');
select is(public.shared_with(:'hana'), '[{"kind": "spark", "title": "Fifty Shades of Test", "loves": "her"}]'::jsonb,
          'Gesprächsstoff alone is still said on the sheet');
select is(public.shared_with(:'jo'),
          '[{"kind": "genre", "keys": ["andere"], "other": "Probelyrik"},
            {"kind": "screen", "title": "Testserie"},
            {"kind": "hobby", "keys": ["andere"], "other": "Probestricken"},
            {"kind": "language", "language": "en"}]'::jsonb,
          'the own word for andere meets the same word; screens, hobbies, language; four at most');
select is(public.shared_with(:'kim'),
          '[{"kind": "drink", "keys": ["andere"], "other": "Probetee"}, {"kind": "emoji", "emojis": ["🧪"]}]'::jsonb,
          'drinks (her own word, case folded) and emojis');
select is(public.shared_with(:'lea'), '[{"kind": "city", "city": "Probstadt"}]'::jsonb, 'the same city');
select ok(tests.kinds(public.shared_with(:'ivy')) = array['near']
          and (public.shared_with(:'ivy') -> 0 ->> 'km')::integer between 25 and 35
          and (public.shared_with(:'ivy') -> 0 ->> 'km')::integer % 5 = 0,
          'under 60 km: the distance in steps of 5 km');
select is(public.shared_with(:'con') ->> 0, '{"kind": "weekend", "names": ["Volume 9001"], "volumes": [9001]}',
          'reasons are there for a connected member too (the sheet, request cards)');

-- ------------------------------------------------ genres are not rationed

-- Genres have no maximum (20270316120000). The genre field is a Dice overlap, 2·shared ÷ (hers + mine), so a member
-- who ticks every box does not dominate: she scores less with a small taste that lies inside hers than two small
-- tastes do with each other, and the same shared genre is worth less the more she lists.
select is(public.matching_dice(array['a', 'b', 'c'], array['a', 'b', 'c'], null, '{}'::jsonb, 50), 1::double precision,
          'two equal lists of three: 1');
select ok(public.matching_dice(array['a', 'b', 'c'], array['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm', 'n', 'o'], null, '{}'::jsonb, 50)
          = 2 * 3 / 18.0,
          'three genres inside a list of fifteen: 6 / 18, far from a full match');
select ok(public.matching_dice(array['a', 'b', 'c'], array['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm', 'n', 'o'], null, '{}'::jsonb, 50)
          < public.matching_dice(array['a', 'b', 'c'], array['a', 'b', 'x'], null, '{}'::jsonb, 50),
          'and below two small tastes that share two of three');

-- ------------------------------------------------------------ nothing to say

select is(public.shared_with(:'ana'), null, 'nothing about herself');
select is(public.shared_with(null), null, 'nor about nobody');
select is(public.shared_with(gen_random_uuid()), null, 'nor about a member who does not exist');
select is(public.shared_with(:'host'), null, 'never about the host');
select is(public.shared_with(:'blk'), null, 'nor a member she blocked');
select is(public.shared_with(:'bkr'), null, 'nor a member who blocked her');
select is(public.shared_with(:'ban'), null, 'nor a banned member');
select is(public.shared_with(:'hid'), null, 'nor the hidden admin');
select is(public.shared_with(:'unf'), null, 'nor an unfinished profile');

-- ---------------------------------------------------------------- suggestions

select is((select member_id from public.member_suggestions() limit 1), :'bea'::uuid, 'Bea, who shares most, comes first');
select ok((select count(*) from public.member_suggestions()) <= 6, 'six at most');
select is((select reasons from public.member_suggestions() where member_id = :'bea'), public.shared_with(:'bea'),
          'with the same reasons as the sheet');
select ok(exists (select 1 from public.member_suggestions() where member_id = :'opt'), 'Opt is suggested while she lets it');
select ok(exists (select 1 from public.member_suggestions() where member_id = :'wd'),
          'a member who declined Ana, once Ana withdrew, is like any other to Ana (the decline stays hidden)');
select ok(not exists (select 1 from public.member_suggestions() where member_id = :'con'), 'not a connected member');
select ok(not exists (select 1 from public.member_suggestions() where member_id = :'req'), 'not one she asked');
select ok(not exists (select 1 from public.member_suggestions() where member_id = :'inc'), 'not one who asked her');
select ok(not exists (select 1 from public.member_suggestions() where member_id = :'dec'), 'not one she declined');
select ok(not exists (select 1 from public.member_suggestions() where member_id = :'rej'),
          'not one who declined her (to her a request still open)');
select ok(not exists (select 1 from public.member_suggestions() where member_id = :'blk'), 'not one she blocked');
select ok(not exists (select 1 from public.member_suggestions() where member_id = :'bkr'), 'not one who blocked her');
select ok(not exists (select 1 from public.member_suggestions() where member_id = :'ban'), 'not a banned member');
select ok(not exists (select 1 from public.member_suggestions() where member_id = :'host'), 'never the host');
select ok(not exists (select 1 from public.member_suggestions() where member_id = :'hid'), 'not the hidden admin');
select ok(not exists (select 1 from public.member_suggestions() where member_id = :'unf'), 'not an unfinished profile');
select ok(not exists (select 1 from public.member_suggestions() where member_id = :'hana'),
          'not on Gesprächsstoff alone');
select ok(not exists (select 1 from public.member_suggestions() where member_id = :'ana'), 'never herself');

-- Privacy: nothing but the reasons' own fields, never a number, a date of
-- birth, a handle or a phone number, whatever she asks.
select ok(not exists (
            select 1
              from (select public.shared_with(m) as r from unnest(array[:'bea', :'fay', :'gil', :'jo', :'kim', :'lea', :'ivy', :'con']::uuid[]) m
                    union all select reasons from public.member_suggestions()) t,
                   jsonb_array_elements(t.r) e,
                   jsonb_object_keys(e) k
             where k not in ('kind', 'title', 'author', 'volumes', 'names', 'name', 'loves', 'keys', 'other', 'city', 'km',
                             'language', 'emojis')),
          'reasons carry only their own fields (no score, no age)');
select ok(not exists (
            select 1
              from (select public.shared_with(m)::text as r from unnest(array[:'bea', :'fay', :'gil', :'jo', :'kim', :'lea', :'ivy', :'con']::uuid[]) m
                    union all select reasons::text from public.member_suggestions()) t
             where t.r ~ '(geheim|1511234567|17699887766|1991|1988|12-24|03-04)'),
          'never Instagram, Goodreads, a phone number or a date of birth');

-- --------------------------------------------------------------- symmetry

reset role;
select tests.act_as(:'bea');
select is(tests.kinds(public.shared_with(:'ana')), array['book', 'weekend', 'dislike', 'sub'],
          'Bea sees the same kinds about Ana');
select is(public.shared_with(:'ana') -> 0 ->> 'title', 'GLASPERLEN PROBE!', 'in her own spelling');
select ok(exists (select 1 from public.member_suggestions() where member_id = :'ana'), 'and Ana is among her suggestions');

reset role;
select tests.act_as(:'gil');
select is(public.shared_with(:'ana'),
          '[{"kind": "sub_love", "title": "Pride & Prejudice", "loves": "her"},
            {"kind": "spark", "title": "Nebelbuch", "loves": "her"}]'::jsonb,
          'SuB and Gesprächsstoff turn round with the side');

reset role;
select tests.act_as(:'dec');
select ok(not exists (select 1 from public.member_suggestions() where member_id = :'ana'),
          'whoever asked is never suggested to the member she declined… ');
reset role;
select tests.act_as(:'wd');
select ok(not exists (select 1 from public.member_suggestions() where member_id = :'ana'),
          '…also after she withdrew');

reset role;
select tests.act_as(:'host');
select is(public.shared_with(:'ana'), null, 'the host gets no reasons either');

reset role;
select tests.act_as(:'unf');
select is((select count(*)::int from public.member_suggestions()), 0, 'an unfinished profile gets no suggestions');

-- ----------------------------------------------------------------- opt-out

reset role;
select is((select in_suggestions from public.accounts where id = :'opt'), true, 'in suggestions by default');
select tests.act_as(:'opt');
select throws_ok(format('update public.accounts set in_suggestions = false where id = %L', :'opt'), '42501',
                 null, 'she cannot write the flag directly');
select throws_ok($$ select public.set_in_suggestions(null) $$, 'in_suggestions_required', 'a null is refused');
select is(public.set_in_suggestions(false), false, 'she switches it off');
select is((select in_suggestions from public.accounts where id = auth.uid()), false, 'stored, readable on her own row');
select is(public.export_my_data() -> 'account' -> 'in_suggestions', 'false'::jsonb, 'and in her export');
select ok(exists (select 1 from public.member_suggestions()), 'she still gets suggestions herself');

reset role;
select tests.act_as(:'ana');
select ok(not exists (select 1 from public.member_suggestions() where member_id = :'opt'),
          'off: she is in nobody''s suggestions');
select isnt(public.shared_with(:'opt'), null, 'but her sheet still says what they share');

-- ------------------------------------------------- ten books to a list

-- Lieblingsbücher hold up to ten books (20270307120000_book_lists.sql), and
-- matching_compare() scales what a shared book is worth by the length of the
-- shorter list (20270307130000_matching_long_lists.sql).
reset role;

-- p_n books of a member's own, `p_shared` of them also on the other's list.
create or replace function tests.long_list(p_id uuid, p_tag text, p_n integer, p_shared text[])
returns void language plpgsql as $$
begin
  for i in 2..p_n loop
    perform tests.book(p_id, 'top', i,
      case when i - 1 <= coalesce(cardinality(p_shared), 0) then p_shared[i - 1] else 'Langliste ' || p_tag || ' ' || i end);
  end loop;
end;
$$;

create or replace function tests.score(p_a uuid, p_b uuid)
returns double precision language sql as $$
  select (public.matching_compare(
            (select s from public.matching_sides() s where s.id = p_a),
            (select s from public.matching_sides() s where s.id = p_b),
            public.matching_df(array(select s from public.matching_sides() s)),
            (select count(*)::int from public.matching_sides()))).score;
$$;

-- Two with ten books each, four of them the same, and a weekend.
select tests.member('Pia') as pia \gset
select tests.member('Quin') as quin \gset
select tests.long_list(:'pia', 'pia', 10, array['Aprikosenwind', 'Bernsteinhaus', 'Chamäleonzeit', 'Distelfeuer']);
select tests.long_list(:'quin', 'quin', 10, array['Bernsteinhaus', 'Aprikosenwind', 'Distelfeuer', 'Chamäleonzeit']);
select tests.weekend(:'pia', 1);
select tests.weekend(:'quin', 1);

-- One shared book among ten, and among three: the same pair of members otherwise.
select tests.member('Rut') as rut \gset
select tests.member('Sia') as sia \gset
select tests.long_list(:'rut', 'rut', 3, array['Einzig geteilt 3']);
select tests.long_list(:'sia', 'sia', 3, array['Einzig geteilt 3']);
select tests.member('Uma') as uma \gset
select tests.member('Vea') as vea \gset
select tests.long_list(:'uma', 'uma', 10, array['Einzig geteilt 10']);
select tests.long_list(:'vea', 'vea', 10, array['Einzig geteilt 10']);

select is((select count(*)::int from public.books where profile_id = :'pia' and kind = 'top'), 10,
  'ten favourites are stored');

select tests.act_as(:'pia');
select is(tests.kinds(public.shared_with(:'quin')), array['book', 'book', 'weekend', 'city'],
  'four shared books read as two lines, and the weekend and the city still make it');
select is((select count(*)::int from jsonb_array_elements(public.shared_with(:'quin')) r where r ->> 'kind' = 'book'), 2,
  'the two strongest of the shared books');

reset role;
select ok(tests.score(:'rut', :'sia') > tests.score(:'uma', :'vea'),
  'one shared book among three counts for more than one among ten');
select ok(tests.score(:'uma', :'vea') > tests.score(:'uma', :'quin'),
  'but it still counts for something: more than no shared book');
select is(tests.score(:'rut', :'sia'), tests.score(:'sia', :'rut'), 'and the score stays symmetric');

select * from finish();
rollback;
