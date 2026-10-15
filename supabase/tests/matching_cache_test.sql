-- The matching, precomputed (20270402120000_matching_cache.sql):
--   supabase test db
--
-- member_suggestions() and shared_with() read the members' sides from matching_cache, rebuilt by
-- matching_cache_fresh() whenever a write changed what a side is made of. Covered: the cache is out of reach of
-- members; after every kind of write (books, profile fields — the second place included,
-- 20270426120000_profile_second_location.sql —, screens, Auto-Buy authors, weekends, aliases, hidden,
-- banned, unfinished) it holds exactly what matching_sides() returns, with the same frequencies and count; writes
-- that change nothing a side reads leave it alone; the two functions answer exactly as computed without the cache,
-- in the same transaction as the write; a deleted member's row goes with her at once.

begin;
select plan(49);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('MCACHE', 'matching cache tests', 50);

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

insert into public.weekends (id, title, starts_on, ends_on, location, volume) values
  ('4a7c0000-0000-4000-8000-0000000000c1', 'Cache-Wochenende', '2026-05-01', '2026-05-03', 'Cachestadt', 9101),
  ('4a7c0000-0000-4000-8000-0000000000c2', 'Zweites Cache-Wochenende', '2026-07-01', '2026-07-03', 'Cachestadt', 9102);

-- A complete member in Cachestadt (far from every seeded city) with one book of her own.
create or replace function tests.member(p_name text)
returns uuid language plpgsql as $$
declare v_id uuid;
begin
  v_id := tests.signup(lower(p_name) || '-' || gen_random_uuid() || '@example.com',
                       jsonb_build_object('name', p_name, 'invite_code', 'MCACHE'));
  update public.profiles
     set birth_date = '1990-06-15', city = 'Cachestadt', lat = 54.09, lng = 13.38,
         genres = array['andere'], genre_other = 'Cachewort'
   where id = v_id;
  insert into public.books (profile_id, kind, position, title, author)
  values (v_id, 'top', 1, 'Das Cachebuch', 'Clara Cache');
  update public.profiles set completed_at = now() where id = v_id;
  return v_id;
end;
$$;

-- The cache, brought up to date, holds exactly what matching_sides() returns, with its frequencies and count.
create or replace function tests.cache_matches()
returns boolean language plpgsql as $$
begin
  perform public.matching_cache_fresh();
  return not exists (select c.side::text from public.matching_cache c
                     except select s::text from public.matching_sides() s)
     and not exists (select s::text from public.matching_sides() s
                     except select c.side::text from public.matching_cache c)
     and (select count(*) from public.matching_cache) = (select count(*) from public.matching_sides())
     and (select m.n from public.matching_cache_meta m) = (select count(*) from public.matching_sides())
     and (select m.df from public.matching_cache_meta m)
         = public.matching_df(array(select s from public.matching_sides() s))
     and (select m.built_version from public.matching_cache_meta m)
         = (select s.version from public.matching_cache_state s);
end;
$$;

create or replace function tests.version()
returns bigint language sql as $$ select version from public.matching_cache_state $$;

-- Where each cached row lies: a rebuild writes new rows, so this changes exactly when it rebuilt.
create or replace function tests.cache_rows()
returns text language sql as $$
  select coalesce(string_agg(ctid::text, ',' order by id), '') from public.matching_cache
$$;

-- shared_with as 20270202120000_matching.sql computed it, without the cache (definer: the tests call it as a member).
create or replace function tests.shared_uncached(p_uid uuid, p_id uuid)
returns jsonb language plpgsql security definer as $$
declare
  v_sides public.matching_side[] := array(select s from public.matching_sides() s);
  v_me public.matching_side;
  v_o public.matching_side;
begin
  select s.* into v_me from unnest(v_sides) s where s.id = p_uid;
  select s.* into v_o from unnest(v_sides) s where s.id = p_id;
  if v_me.id is null or v_o.id is null then return null; end if;
  return (select c.reasons from public.matching_compare(v_me, v_o, public.matching_df(v_sides), cardinality(v_sides)) c);
end;
$$;

-- member_suggestions as 20270202120000_matching.sql computed it, without the cache.
create or replace function tests.suggestions_uncached(p_uid uuid)
returns table (member_id uuid, reasons jsonb) language plpgsql security definer as $$
declare
  v_sides public.matching_side[] := array(select s from public.matching_sides() s);
  v_me public.matching_side;
  v_df jsonb;
begin
  select s.* into v_me from unnest(v_sides) s where s.id = p_uid;
  if v_me.id is null then return; end if;
  v_df := public.matching_df(v_sides);
  return query
    select o.id, c.reasons
      from unnest(v_sides) o
      join public.accounts a on a.id = o.id
     cross join lateral public.matching_compare(v_me, o, v_df, cardinality(v_sides)) c
     where o.id <> p_uid and a.in_suggestions and not a.is_host
       and public.member_visible(o.id)
       and not exists (
             select 1 from public.connections cn
              where ((cn.requester_id = p_uid and cn.addressee_id = o.id)
                     or (cn.requester_id = o.id and cn.addressee_id = p_uid))
                and (public.connection_view(cn, p_uid) <> 'none'
                     or (cn.status = 'declined' and cn.addressee_id = p_uid)))
       and jsonb_path_exists(c.reasons, '$[*] ? (@.kind != "spark")')
     order by c.score desc, o.id
     limit 6;
end;
$$;

grant usage on schema tests to authenticated;

select tests.member('Cora') as cora \gset
select tests.member('Dina') as dina \gset
select tests.member('Edda') as edda \gset
select tests.member('Fine') as fine \gset
insert into public.books (profile_id, kind, position, title, author) values
  (:'cora', 'top', 2, 'Die Bücherdiebin', 'Markus Zusak'),
  (:'dina', 'top', 2, 'The Book Thief', 'Markus Zusak'),
  (:'edda', 'sub', 1, 'Die Buecherdiebin', 'Markus Zusak'),
  (:'cora', 'hate', 1, 'Ein Cache-Verriss', null);
insert into public.profile_weekends (profile_id, weekend_id) values
  (:'cora', '4a7c0000-0000-4000-8000-0000000000c1'), (:'dina', '4a7c0000-0000-4000-8000-0000000000c1');
insert into public.connections (requester_id, addressee_id, status, responded_at) values
  (:'cora', :'fine', 'accepted', now());

-- ---------------------------------------------------------------- privileges

select ok(not has_table_privilege('authenticated', 'public.matching_cache', 'select'), 'members cannot read the cache');
select ok(not has_table_privilege('anon', 'public.matching_cache', 'select'), 'nor visitors');
select ok(not has_table_privilege('authenticated', 'public.matching_cache_meta', 'select')
          and not has_table_privilege('authenticated', 'public.matching_cache_state', 'select')
          and not has_table_privilege('authenticated', 'public.matching_cache_state', 'update'),
          'nor its build or its version');
select ok((select bool_and(relrowsecurity) from pg_class
            where oid in ('public.matching_cache'::regclass, 'public.matching_cache_meta'::regclass,
                          'public.matching_cache_state'::regclass)),
          'RLS is on for all three');
select ok(not has_function_privilege('authenticated', 'public.matching_cache_fresh()', 'execute')
          and not has_function_privilege('anon', 'public.matching_cache_fresh()', 'execute'),
          'nobody but the functions rebuilds it');
select ok(not has_function_privilege('authenticated', 'public.matching_sides()', 'execute'),
          'the sides stay out of reach too');
select is((select string_agg(provolatile::text, ',' order by proname) from pg_proc
            where oid in ('public.member_suggestions()'::regprocedure, 'public.shared_with(uuid)'::regprocedure)),
          'v,v', 'both readers are volatile: PostgREST runs them read-write (they may rebuild)');

-- ---------------------------------------------------------------- the build

select ok(tests.cache_matches(), 'the cache holds exactly the sides, frequencies and count of matching_sides()');
select ok(exists (select 1 from public.matching_cache where id = :'cora'), 'a complete member has a row');

select tests.cache_rows() as rows0 \gset
select public.matching_cache_fresh();
select is(tests.cache_rows(), :'rows0', 'fresh: asking again rebuilds nothing');

-- ------------------------------------------------- writes that change a side

select tests.version() as v \gset
insert into public.books (profile_id, kind, position, title, author) values (:'dina', 'top', 3, 'Cache-Roman', 'Ida Cache');
select ok(tests.version() > :v, 'a new book bumps the version');
select ok(tests.cache_matches(), '… and the rebuilt cache matches');

select tests.version() as v \gset
update public.books set title = 'Cache Roman!' where profile_id = :'dina' and kind = 'top' and position = 3;
select ok(tests.version() > :v, 'a changed title bumps it');
select ok(tests.cache_matches(), '… and the cache matches (the folded key of another spelling)');

select tests.version() as v \gset
delete from public.books where profile_id = :'dina' and kind = 'top' and position = 3;
select ok(tests.version() > :v and tests.cache_matches(), 'a deleted book: bumped, matches');

select tests.version() as v \gset
update public.profiles set genres = array['romance', 'andere'], hobbies = array['andere'], hobby_other = 'Cachen'
 where id = :'edda';
select ok(tests.version() > :v and tests.cache_matches(), 'genres and hobbies: bumped, matches');

select tests.version() as v \gset
update public.profiles set city = 'Fernstadt', lat = 48.57, lng = 13.43 where id = :'fine';
select ok(tests.version() > :v and tests.cache_matches(), 'the city: bumped, matches');

-- Ein zweiter Ort ist eine Eingabe wie der erste (20270426120000_profile_second_location.sql): Abstand und
-- "gleiche Stadt" gelten über beide, also muss auch er den Cache wecken.
select tests.version() as v \gset
update public.profiles set city2 = 'Nahstadt', lat2 = 54.10, lng2 = 13.40 where id = :'fine';
select ok(tests.version() > :v and tests.cache_matches(), 'the second place: bumped, matches');

select tests.version() as v \gset
insert into public.screens (profile_id, position, title, kind, tmdb_id, tmdb_checked_at) values
  (:'cora', 1, 'Cacheserie', 'tv', 919191, now());
insert into public.screens (profile_id, position, title) values (:'dina', 1, 'cacheserie!');
select ok(tests.version() > :v and tests.cache_matches(), 'screens, picked and typed: bumped, matches');
select is((select (c.side).screens -> 0 ->> 'k' from public.matching_cache c where c.id = :'dina'), 'tmdb:tv:919191',
          'the typed title takes the picked entry, as before');

select tests.version() as v \gset
insert into public.autobuy_authors (profile_id, position, name, ol_key) values
  (:'cora', 1, 'Clara Cache', 'OL919191A'), (:'dina', 1, 'clara cache', null);
select ok(tests.version() > :v and tests.cache_matches(), 'Auto-Buy authors: bumped, matches');

select tests.version() as v \gset
update public.autobuy_authors set ol_key = 'OL919192A' where profile_id = :'cora';
select ok(tests.version() > :v and tests.cache_matches(), 'an author''s Open Library key: bumped, matches');

select tests.version() as v \gset
insert into public.profile_weekends (profile_id, weekend_id) values (:'edda', '4a7c0000-0000-4000-8000-0000000000c2');
select ok(tests.version() > :v and tests.cache_matches(), 'a weekend of hers: bumped, matches');

select tests.version() as v \gset
update public.weekends set starts_on = '2026-04-01', ends_on = '2026-04-03' where id = '4a7c0000-0000-4000-8000-0000000000c2';
select ok(tests.version() > :v and tests.cache_matches(), 'a weekend''s date (the order): bumped, matches');

select tests.version() as v \gset
insert into public.book_aliases (alias_key, canonical_key)
values (public.matching_fold('Das Cachebuch'), public.matching_fold('The Cache Book'))
on conflict do nothing;
select ok(tests.version() > :v and tests.cache_matches(), 'a new alias: bumped, matches');

select tests.version() as v \gset
update public.accounts set role = 'admin', hidden = true where id = :'fine';
select ok(tests.version() > :v and tests.cache_matches(), 'hidden: bumped, matches');
select ok(not exists (select 1 from public.matching_cache where id = :'fine'), '… and she has no row any more');
update public.accounts set hidden = false where id = :'fine';

select tests.version() as v \gset
update public.accounts set banned_at = now() where id = :'edda';
select ok(tests.version() > :v and tests.cache_matches(), 'banned: bumped, matches');
select ok(not exists (select 1 from public.matching_cache where id = :'edda'), '… and she has no row');
update public.accounts set banned_at = null where id = :'edda';

select tests.version() as v \gset
update public.profiles set completed_at = null where id = :'dina';
select ok(tests.version() > :v and tests.cache_matches(), 'unfinished: bumped, matches');
select ok(not exists (select 1 from public.matching_cache where id = :'dina'), '… and she has no row');
update public.profiles set completed_at = now() where id = :'dina';

-- ----------------------------------------- writes that change nothing a side reads

select tests.cache_matches();
select tests.version() as v \gset
select tests.cache_rows() as rows1 \gset
update public.profiles set bio = 'Neu geschrieben', job = 'Cacherin' where id = :'cora';
update public.books set updated_at = now() - interval '1 day' where profile_id = :'cora';
update public.screens set poster = null, year = 2001 where profile_id = :'cora';
update public.autobuy_authors set top_work = 'Das Cachebuch' where profile_id = :'cora';
update public.weekends set location = 'Anderswo' where id = '4a7c0000-0000-4000-8000-0000000000c1';
update public.accounts set in_suggestions = false where id = :'fine';
update public.accounts set in_suggestions = true where id = :'fine';
select is(tests.version(), :v::bigint, 'bio, job, a cover date, a poster, a top work, a weekend''s place, the opt-out: no bump');
select public.matching_cache_fresh();
select is(tests.cache_rows(), :'rows1', '… so nothing is rebuilt');

-- ---------------------------------------------------- the same answers as without the cache

select tests.act_as(:'cora');
select is(public.shared_with(:'dina'), tests.shared_uncached(:'cora', :'dina'), 'shared_with: the same reasons as without the cache');
select ok(jsonb_array_length(public.shared_with(:'dina')) > 0, '… and there are some (the book under its English title, the weekend, the city)');
select is(public.shared_with(:'edda'), tests.shared_uncached(:'cora', :'edda'), 'shared_with another: the same');
select results_eq('select member_id, reasons from public.member_suggestions()',
                  format('select member_id, reasons from tests.suggestions_uncached(%L)', :'cora'),
                  'member_suggestions: the same members, reasons and order as without the cache');

-- A write in the same transaction (as the member, through the function she uses) is seen at once.
select public.set_books('top', '[{"title":"Das Cachebuch","author":"Clara Cache"},{"title":"Nebelcache","author":"Nora Cache"}]'::jsonb);
reset role;
insert into public.books (profile_id, kind, position, title, author) values (:'dina', 'top', 4, 'Nebelcache', 'Nora Cache');
select tests.act_as(:'cora');
select ok(exists (select 1 from jsonb_array_elements(public.shared_with(:'dina')) r where r ->> 'title' = 'Nebelcache'),
          'a book written in this transaction is shared at once');
select is(public.shared_with(:'dina'), tests.shared_uncached(:'cora', :'dina'), '… with the same reasons as without the cache');
select results_eq('select member_id, reasons from public.member_suggestions()',
                  format('select member_id, reasons from tests.suggestions_uncached(%L)', :'cora'),
                  'member_suggestions after it: the same as without the cache');
select tests.act_as(:'dina');
select results_eq('select member_id, reasons from public.member_suggestions()',
                  format('select member_id, reasons from tests.suggestions_uncached(%L)', :'dina'),
                  'and for the other member too');
select is(public.shared_with(:'cora'), tests.shared_uncached(:'dina', :'cora'), 'shared_with from her side: the same');

-- Unchanged guards: not signed in, the caller herself, an unfinished profile.
reset role;
select set_config('request.jwt.claims', '', true);
select throws_ok('select public.shared_with(''' || :'cora' || ''')', '42501', 'not_signed_in', 'shared_with still needs a member');
select throws_ok('select * from public.member_suggestions()', '42501', 'not_signed_in', 'and so do suggestions');
select tests.act_as(:'cora');
select is(public.shared_with(:'cora'), null, 'nothing about herself');
reset role;
update public.profiles set completed_at = null where id = :'cora';
select tests.act_as(:'cora');
select is((select count(*)::int from public.member_suggestions()), 0, 'unfinished: no suggestions, as before');
reset role;
update public.profiles set completed_at = now() where id = :'cora';

-- ------------------------------------------------------------- deletion

select tests.cache_matches();
delete from auth.users where id = :'edda';
select ok(not exists (select 1 from public.matching_cache where id = :'edda'),
          'a deleted member''s row goes with her at once, before any rebuild');
select ok(tests.cache_matches(), 'and the next build matches');
select ok(exists (select 1 from public.matching_cache where id = :'cora'), 'the others stay');

select * from finish();
rollback;
