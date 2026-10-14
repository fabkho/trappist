-- The matching, precomputed (r10: the database load of 14 Oct 2026, workstream C; owner-approved that day).
--
-- Until now every call of member_suggestions() and shared_with() built every member's side from scratch
-- (matching_sides(): the books canon of the whole community, screens, authors, weekends), then the document
-- frequencies (matching_df) and only then compared: O(members) per call, about 670 ms on the hosted project at
-- ~100 members and 34 % of its database time on 14 Oct 2026. The sides depend only on the members' profiles,
-- never on who asks, so they are now kept in a table and rebuilt only after something they are made of changed.
--
--   matching_cache          one row per member who has a side (exactly what matching_sides() returns): the side
--   matching_cache_meta     one row: the document frequencies and the member count of that build, and the version
--                           of the inputs it was built from
--   matching_cache_state    one row: the version of the inputs. Every write that can change a side bumps it, by
--                           triggers on profiles, accounts, books, screens, autobuy_authors, profile_weekends,
--                           weekends and book_aliases (an UPDATE only when a column matching_sides() reads changed)
--   matching_cache_fresh()  called first by member_suggestions() and shared_with(): when the version the cache was
--                           built from is not the current one, rebuilds it (one at a time, the others wait for it and
--                           then find it fresh), else does nothing
--
-- The results stay exactly the same: the cache holds what matching_sides() returns, and the two functions compare
-- with the same matching_compare(), document frequencies and member count as before (pgTAP: matching_cache_test.sql
-- checks the cache against matching_sides() after every kind of write; the matching suites are unchanged).
--
-- Why a lazy rebuild and not a side per member refreshed on write: a member's side depends on everybody's data (the
-- canonical key of a title is the spelling most members use, a typed screen title takes the TMDB entry most members
-- picked, an author's key the name most of her entries carry), so one write can change other members' sides, and the
-- document frequencies always. A whole rebuild after a change is one matching_sides() call (≈ 90 ms locally at 250
-- members since its screens part is set-based, below), where every call paid ≈ 500 ms before.
--
-- Why it stays correct under concurrency (read committed, as PostgREST runs): a writer bumps the version in the same
-- transaction as its write, so both become visible together. The rebuild reads the version first and builds after
-- (a later statement, a later snapshot): a write it already sees but whose bump it missed only causes one more
-- rebuild, never a stale cache. Readers take the side, the frequencies and the count in one statement, so they never
-- mix two builds. The version row is locked by writers only (from their bump to their commit); the rebuild takes an
-- advisory lock and writes matching_cache / matching_cache_meta, never the version row.
--
-- member_suggestions() and shared_with() are VOLATILE now (they may write the cache): PostgREST runs STABLE functions in
-- a read-only transaction. The app calls both by POST (supabase-js `rpc` without `get`), which stays as it is.
--
-- A later migration that changes what a side is made of (matching_sides, matching_canon, the matching_side type, the
-- folding functions) must bump the version:
--   update public.matching_cache_state set version = version + 1 where singleton;
--
-- Privacy: the cache holds what matching_sides() derives from fields the members entered (no new data); RLS on, no
-- policy, no grant, read only by the two security definer functions. A member's row goes with her profile (foreign
-- key, on delete cascade); a hidden or banned member's row is gone at the next rebuild, which comes before any read.
-- export_my_data() is unchanged (derived data, not data of hers; her export already holds everything it is made of),
-- and so is the Datenschutz text („berechnet die Datenbank bei uns, wen du kennenlernen könntest“ still holds).
--
-- Rebuilt from its latest definition: matching_sides (20270318120000_profile_fields_autobuy_authors.sql), with the
-- screens' keys set-based; member_suggestions, shared_with (20270202120000_matching.sql).

-- ------------------------------------------------------------ matching_sides

-- As in 20270318120000_profile_fields_autobuy_authors.sql, except that the key of a typed screen title (`sk`) is found
-- set-based: every title folded once, the most common TMDB entry per folded title once, then a join. Before, a
-- correlated subquery folded every screen title again for every typed one (≈ 420 of 510 ms at 250 members). Same
-- result: the entry with the most rows among those with that folded title, ties by kind, then id.
create or replace function public.matching_sides()
returns setof public.matching_side
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  with bk as materialized (select * from public.matching_canon()),
  -- A title with a TMDB entry is the same title for two members by its id, kind included (a film and a series
  -- of one name are two). One she typed (no id) is by its folded title; if somebody has the title with an id,
  -- hers is that entry too (the most common one when titles collide), so a typed „Dark“ meets a picked one.
  sf as materialized (
    select s.profile_id, s.position, s.title, s.kind, s.tmdb_id, public.matching_fold(s.title) as f
      from public.screens s),
  st as materialized (
    select distinct on (g.f) g.f, 'tmdb:' || g.kind || ':' || g.tmdb_id as k
      from (select x.f, x.kind, x.tmdb_id, count(*) as n
              from sf x where x.tmdb_id is not null
             group by x.f, x.kind, x.tmdb_id) g
     order by g.f, g.n desc, g.kind, g.tmdb_id),
  sk as materialized (
    select s.profile_id, s.position, s.title,
           case when s.tmdb_id is not null then 'tmdb:' || s.kind || ':' || s.tmdb_id
                else coalesce(t.k, s.f) end as k
      from sf s
      left join st t on s.tmdb_id is null and t.f = s.f),
  -- The authors: the name folded once per row (matching_author_key is the costly call), then the identity. Two
  -- entries are one author when their folded names are equal: the Open Library key only joins spellings (every
  -- entry with one key reads as the name most of them carry), because Open Library has several records for one
  -- popular author and the search hands out whichever it ranks first, so two members who both picked „Colleen
  -- Hoover“ need not hold the same key.
  ab0 as materialized (
    select x.profile_id, x.position, x.name, x.ol_key, public.matching_author_key(x.name) as a
      from public.autobuy_authors x),
  abkey as materialized (
    select g.ol_key, (array_agg(g.a order by g.n desc, g.a))[1] as a
      from (select ol_key, a, count(*) as n from ab0 where ol_key is not null and a is not null group by ol_key, a) g
     group by g.ol_key),
  ab as materialized (
    select x.profile_id, x.position, x.name, x.a, x.ol_key is not null as picked, 'n:' || coalesce(c.a, x.a) as k
      from ab0 x left join abkey c on c.ol_key = x.ol_key
     where x.a is not null)
  select p.id, p.city, p.lat, p.lng,
         coalesce((select jsonb_agg(jsonb_build_object('k', b.k, 'title', b.title, 'author', b.author, 'a', b.a)
                                    order by b.book_position)
                     from bk b where b.profile_id = p.id and b.kind = 'top'), '[]'),
         coalesce((select jsonb_agg(jsonb_build_object('k', b.k, 'title', b.title) order by b.book_position)
                     from bk b where b.profile_id = p.id and b.kind = 'hate'), '[]'),
         coalesce((select jsonb_agg(jsonb_build_object('k', b.k, 'title', b.title) order by b.book_position)
                     from bk b where b.profile_id = p.id and b.kind = 'sub'), '[]'),
         coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'title', w.title, 'volume', w.volume)
                                    order by w.starts_on desc, w.title)
                     from public.profile_weekends pw join public.weekends w on w.id = pw.weekend_id
                    where pw.profile_id = p.id), '[]'),
         public.matching_keys(p.genres, p.genre_other), p.genre_other,
         public.matching_keys(p.hobbies, p.hobby_other), p.hobby_other,
         public.matching_keys(p.drinks, p.drink_other), p.drink_other,
         coalesce((select jsonb_agg(jsonb_build_object('k', sc.k, 'title', sc.title) order by sc.position)
                     from sk sc where sc.profile_id = p.id), '[]'),
         coalesce(p.emojis, '{}'),
         p.reading_language,
         coalesce((select jsonb_agg(jsonb_build_object('k', b.k, 'a', b.a, 'name', b.name, 'ol', b.picked) order by b.position)
                     from ab b where b.profile_id = p.id), '[]')
    from public.profiles p
    join public.accounts a on a.id = p.id
   where p.completed_at is not null
     and a.banned_at is null
     and not a.hidden;
$$;

revoke all on function public.matching_sides() from public, anon, authenticated;

-- ------------------------------------------------------------ the cache

create table public.matching_cache (
  id   uuid primary key references public.profiles (id) on delete cascade,
  side public.matching_side not null
);

comment on table public.matching_cache is
  'Each member''s matching side as matching_sides() returns it, rebuilt by matching_cache_fresh() when the inputs '
  'changed (20270402120000_matching_cache.sql). Read only by member_suggestions() and shared_with(); members never see it.';

create table public.matching_cache_meta (
  singleton     boolean primary key default true check (singleton),
  built_version bigint not null default 0,
  df            jsonb not null default '{}',
  n             integer not null default 0,
  built_at      timestamptz
);

comment on table public.matching_cache_meta is
  'The build of matching_cache: the version of matching_cache_state it was built from, the document frequencies '
  '(matching_df) and the member count it was built with.';

create table public.matching_cache_state (
  singleton boolean primary key default true check (singleton),
  version   bigint not null default 1
);

comment on table public.matching_cache_state is
  'The version of what the matching sides are made of, bumped by every write that can change a side (triggers '
  'matching_cache_*). A migration that changes what a side is made of bumps it too: '
  'update public.matching_cache_state set version = version + 1 where singleton;';

insert into public.matching_cache_meta default values;
insert into public.matching_cache_state default values;

alter table public.matching_cache enable row level security;
alter table public.matching_cache_meta enable row level security;
alter table public.matching_cache_state enable row level security;
-- No policy, no grant: read and written by the security definer functions and triggers below only.
revoke all on public.matching_cache, public.matching_cache_meta, public.matching_cache_state
  from public, anon, authenticated;

-- ------------------------------------------------------------ invalidation

create or replace function public.matching_cache_touch()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  -- Every statement here has a WHERE: PostgREST's sessions load safeupdate, which refuses an UPDATE or DELETE
  -- without one, in functions and triggers too.
  update public.matching_cache_state set version = version + 1 where singleton;
  return null;
end;
$$;

revoke all on function public.matching_cache_touch() from public, anon, authenticated;

-- INSERT, DELETE and TRUNCATE once per statement; an UPDATE once per row whose matching columns changed (after the
-- BEFORE triggers, so a value they set counts too).
create trigger matching_cache_profiles_rows after insert or delete on public.profiles
  for each statement execute function public.matching_cache_touch();
create trigger matching_cache_profiles_update after update on public.profiles
  for each row when ((old.completed_at, old.city, old.lat, old.lng, old.genres, old.genre_other, old.hobbies,
                      old.hobby_other, old.drinks, old.drink_other, old.emojis, old.reading_language)
                     is distinct from
                     (new.completed_at, new.city, new.lat, new.lng, new.genres, new.genre_other, new.hobbies,
                      new.hobby_other, new.drinks, new.drink_other, new.emojis, new.reading_language))
  execute function public.matching_cache_touch();
create trigger matching_cache_profiles_truncate after truncate on public.profiles
  for each statement execute function public.matching_cache_touch();

create trigger matching_cache_accounts_rows after insert or delete on public.accounts
  for each statement execute function public.matching_cache_touch();
create trigger matching_cache_accounts_update after update on public.accounts
  for each row when ((old.banned_at, old.hidden) is distinct from (new.banned_at, new.hidden))
  execute function public.matching_cache_touch();
create trigger matching_cache_accounts_truncate after truncate on public.accounts
  for each statement execute function public.matching_cache_touch();

create trigger matching_cache_books_rows after insert or delete on public.books
  for each statement execute function public.matching_cache_touch();
create trigger matching_cache_books_update after update on public.books
  for each row when ((old.profile_id, old.kind, old.position, old.title, old.author)
                     is distinct from (new.profile_id, new.kind, new.position, new.title, new.author))
  execute function public.matching_cache_touch();
create trigger matching_cache_books_truncate after truncate on public.books
  for each statement execute function public.matching_cache_touch();

create trigger matching_cache_screens_rows after insert or delete on public.screens
  for each statement execute function public.matching_cache_touch();
create trigger matching_cache_screens_update after update on public.screens
  for each row when ((old.profile_id, old.position, old.title, old.kind, old.tmdb_id)
                     is distinct from (new.profile_id, new.position, new.title, new.kind, new.tmdb_id))
  execute function public.matching_cache_touch();
create trigger matching_cache_screens_truncate after truncate on public.screens
  for each statement execute function public.matching_cache_touch();

create trigger matching_cache_autobuy_rows after insert or delete on public.autobuy_authors
  for each statement execute function public.matching_cache_touch();
create trigger matching_cache_autobuy_update after update on public.autobuy_authors
  for each row when ((old.profile_id, old.position, old.name, old.ol_key)
                     is distinct from (new.profile_id, new.position, new.name, new.ol_key))
  execute function public.matching_cache_touch();
create trigger matching_cache_autobuy_truncate after truncate on public.autobuy_authors
  for each statement execute function public.matching_cache_touch();

create trigger matching_cache_profile_weekends_rows after insert or update or delete on public.profile_weekends
  for each statement execute function public.matching_cache_touch();
create trigger matching_cache_profile_weekends_truncate after truncate on public.profile_weekends
  for each statement execute function public.matching_cache_touch();

create trigger matching_cache_weekends_rows after insert or delete on public.weekends
  for each statement execute function public.matching_cache_touch();
create trigger matching_cache_weekends_update after update on public.weekends
  for each row when ((old.id, old.title, old.volume, old.starts_on)
                     is distinct from (new.id, new.title, new.volume, new.starts_on))
  execute function public.matching_cache_touch();
create trigger matching_cache_weekends_truncate after truncate on public.weekends
  for each statement execute function public.matching_cache_touch();

create trigger matching_cache_book_aliases_rows after insert or update or delete on public.book_aliases
  for each statement execute function public.matching_cache_touch();
create trigger matching_cache_book_aliases_truncate after truncate on public.book_aliases
  for each statement execute function public.matching_cache_touch();

-- ------------------------------------------------------------ the rebuild

-- Makes matching_cache and matching_cache_meta match the current inputs. Cheap when they do (two one-row reads).
create or replace function public.matching_cache_fresh()
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_catalog
as $$
declare
  v_version bigint;
begin
  if (select s.version from public.matching_cache_state s)
     = (select m.built_version from public.matching_cache_meta m) then
    return;
  end if;

  -- One rebuild at a time; whoever waited here finds the cache fresh afterwards (or rebuilds once more when a write
  -- came in meanwhile).
  perform pg_advisory_xact_lock(hashtextextended('public.matching_cache', 0));

  -- The version first, the inputs after (a later snapshot): see the top of this file.
  select s.version into v_version from public.matching_cache_state s;
  if v_version = (select m.built_version from public.matching_cache_meta m) then
    return;
  end if;

  delete from public.matching_cache where id is not null;  -- a WHERE for safeupdate (see matching_cache_touch)
  insert into public.matching_cache (id, side) select s.id, s from public.matching_sides() s;
  update public.matching_cache_meta m
     set built_version = v_version,
         df = public.matching_df(array(select c.side from public.matching_cache c)),
         n = (select count(*) from public.matching_cache),
         built_at = now()
   where m.singleton;
end;
$$;

revoke all on function public.matching_cache_fresh() from public, anon, authenticated;

-- ------------------------------------------------------------ the readers

-- As in 20270202120000_matching.sql, from the cache: the sides, the frequencies and the count in one statement.
create or replace function public.shared_with(p_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_id is null or p_id = v_uid or not public.member_visible(p_id)
     or public.is_host_account(p_id) or public.is_host_account(v_uid) then
    return null;
  end if;
  perform public.matching_cache_fresh();
  -- Null when either has no side (unfinished, banned, hidden).
  return (select c.reasons
            from public.matching_cache_meta m
            join public.matching_cache me on me.id = v_uid
            join public.matching_cache o on o.id = p_id
           cross join lateral public.matching_compare(me.side, o.side, m.df, m.n) c);
end;
$$;

-- As in 20270202120000_matching.sql, from the cache.
create or replace function public.member_suggestions()
returns table (member_id uuid, reasons jsonb)
language plpgsql
volatile
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  perform public.matching_cache_fresh();

  -- Unfinished, banned or hidden: she has no side, so nobody to suggest (or is not asked).
  return query
    select o.id, c.reasons
      from public.matching_cache_meta m
      join public.matching_cache me on me.id = v_uid
      join public.matching_cache o on o.id <> v_uid
      join public.accounts a on a.id = o.id
     cross join lateral public.matching_compare(me.side, o.side, m.df, m.n) c
     where a.in_suggestions
       and not a.is_host
       and public.member_visible(o.id)
       -- Connected, asked or asked by her (as she sees it), or declined by her.
       and not exists (
             select 1 from public.connections cn
              where ((cn.requester_id = v_uid and cn.addressee_id = o.id)
                     or (cn.requester_id = o.id and cn.addressee_id = v_uid))
                and (public.connection_view(cn, v_uid) <> 'none'
                     or (cn.status = 'declined' and cn.addressee_id = v_uid)))
       -- At least one thing to say about her besides Gesprächsstoff.
       and jsonb_path_exists(c.reasons, '$[*] ? (@.kind != "spark")')
     order by c.score desc, o.id
     limit 6;
end;
$$;
