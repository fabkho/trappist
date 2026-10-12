-- Test round 8: nothing in a profile is owed beyond her name, her birthday and her city, and what she does bring
-- is not rationed.
--
--   * Genres: no maximum. profiles_genres_count keeps the one rule that is not about how many (no null among
--     them); an empty list and the whole list of options are both fine. Matching needs no change: the genre
--     field is a rarity-weighted Dice overlap, 2·|shared| ÷ (|mine| + |hers|), which already shrinks when one side
--     lists many genres (docs/matching/scoring.md, "Many genres"); web/app/copy/matching.ts says at most three of the
--     shared ones in the reason sentence.
--   * Serien & Filme: 0 to 10, like the books (20270314120000): set_screens() loses screens_min_three. A list of one
--     or two titles is as good as any.
--
-- Nothing stored changes.

-- ------------------------------------------------------------------- genres

alter table public.profiles drop constraint profiles_genres_count;
alter table public.profiles
  add constraint profiles_genres_count
    check (genres is null or array_position(genres, null) is null);

comment on column public.profiles.genres is
  'Favourite genres: any number of distinct keys of profile_options (kind genre) or andere, none included; a key '
  'she adds must be offered (profiles_genres_known), no key twice, no null among them (profiles_genres_count). '
  'Null before she has chosen, and when she has none.';

-- ------------------------------------------------------------- set_screens

-- As in 20270312130000_screens_tmdb_refresh.sql, without the minimum of three: any list of none to ten.
create or replace function public.set_screens(p_items jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_known jsonb;
  v_keys text[];
  v_titles text[];
begin
  if v_uid is null or not exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or exists (select 1 from jsonb_array_elements(p_items) e where jsonb_typeof(e) <> 'object') then
    raise exception 'screens_items_invalid' using errcode = 'check_violation';
  end if;
  if jsonb_array_length(p_items) > 10 then
    raise exception 'screens_too_many' using errcode = 'check_violation';
  end if;

  select array_agg(public.screen_identity(btrim(coalesce(t.item ->> 'title', '')), nullif(t.item ->> 'kind', ''),
                                          nullif(t.item ->> 'tmdb_id', '')::integer) order by t.ord),
         array_agg(public.screen_key(t.item ->> 'title') order by t.ord)
    into v_keys, v_titles
    from jsonb_array_elements(p_items) with ordinality as t(item, ord);

  -- The same entry, or the same title, twice.
  if (select count(distinct k) from unnest(v_keys) k) <> coalesce(cardinality(v_keys), 0)
     or (select count(distinct k) from unnest(v_titles) k) <> coalesce(cardinality(v_titles), 0) then
    raise exception 'screens_duplicate' using errcode = 'check_violation';
  end if;

  -- The posters she has, before the list is replaced.
  select coalesce(jsonb_agg(jsonb_build_object('key', public.screen_identity(s.title, s.kind, s.tmdb_id),
                                               'poster', s.poster, 'checked', s.tmdb_checked_at)), '[]'::jsonb)
    into v_known
    from public.screens s where s.profile_id = v_uid;

  delete from public.screens where profile_id = v_uid;

  insert into public.screens (profile_id, position, title, kind, tmdb_id, year, poster, tmdb_checked_at)
  select v_uid, t.ord::smallint, btrim(coalesce(t.item ->> 'title', '')),
         nullif(t.item ->> 'kind', ''), nullif(t.item ->> 'tmdb_id', '')::integer, nullif(t.item ->> 'year', '')::smallint,
         coalesce(
           nullif(t.item ->> 'poster', ''),
           (select k.poster
              from jsonb_to_recordset(v_known) as k(key text, poster text)
             where k.key = public.screen_identity(btrim(coalesce(t.item ->> 'title', '')), nullif(t.item ->> 'kind', ''),
                                                  nullif(t.item ->> 'tmdb_id', '')::integer)
               and k.poster is not null
             limit 1)),
         -- The clock of TMDB's six months: an entry she keeps keeps its date, a newly picked one starts now.
         case when nullif(t.item ->> 'tmdb_id', '') is null then null
              else coalesce(
                (select k.checked
                   from jsonb_to_recordset(v_known) as k(key text, checked timestamptz)
                  where k.key = public.screen_identity(btrim(coalesce(t.item ->> 'title', '')), nullif(t.item ->> 'kind', ''),
                                                       nullif(t.item ->> 'tmdb_id', '')::integer)
                  limit 1), now()) end
    from jsonb_array_elements(p_items) with ordinality as t(item, ord);

  perform public.screens_refresh_mirror(v_uid);
end;
$$;

comment on function public.set_screens(jsonb) is
  'Replaces the caller''s Serien & Filme with p_items, a JSON array of up to ten {title, kind?, tmdb_id?, year?, '
  'poster?} in display order (kind and tmdb_id together or not at all; poster: a path in the bucket `covers`, '
  'without one the poster she already has for that entry stays). Any list is fine, none included. The same entry '
  'or title twice raises screens_duplicate, more than ten screens_too_many. Atomic: on any error the old list stays. '
  'Also refreshes the profiles.top_screens mirror; an entry from TMDB keeps its tmdb_checked_at when she keeps it, '
  'a newly picked one starts now.';
