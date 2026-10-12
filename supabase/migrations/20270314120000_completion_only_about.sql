-- What a complete profile needs (the owner): her name, her
-- birthday and the city she lives in. Everything else is a bonus.
--
-- Completion used to ask for a Lieblingsgenre and three Lieblingsbücher too, and
-- a complete profile kept them: the wizard could not finish without them,
-- set_books refused a favourites list of fewer than three and the deferred
-- trigger refused to take the third one away (top_books_required). The friends
-- testing it just want in; what they read and watch can come later. So:
--
--   * profile_missing() names name, birth_date and city (with its coordinates)
--     and nothing else: what complete_profile() asks and what the Orga's member
--     list shows as missing;
--   * profiles_keep_minimum() keeps those three on a complete profile and
--     nothing else: her genres may be emptied again;
--   * a book list is 0 to 10 of any kind, favourites included: the minimum of
--     three goes, its top_books_required with it (set_books and the trigger);
--   * genres are 0 to 3: no genre is as good as none.
--
-- Nothing stored changes and nobody loses a completion: the rule only ever says
-- what is missing of a profile that is not complete yet.

-- ------------------------------------------------------------ profile_missing

-- As in 20270307120000_book_lists.sql, with the bonus fields gone from the
-- list: a genre and her books are what she brings, not what she owes.
create or replace function public.profile_missing(p_id uuid)
returns text[]
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select array_remove(array[
    case when p.name is null then 'name' end,
    case when p.birth_date is null then 'birth_date' end,
    case when p.city is null or p.lat is null or p.lng is null then 'city' end
  ], null)
  from public.profiles p
  where p.id = p_id;
$$;

comment on function public.profile_missing(uuid) is
  'Keys of the required fields a profile still lacks: name, birth_date, city (with its coordinates). '
  'Genres, books, her photo and her words are bonuses and never named. Empty when complete enough to be '
  'completed; null when there is no such profile.';

revoke all on function public.profile_missing(uuid) from public, anon, authenticated;

-- ------------------------------------------------------ profiles_keep_minimum

-- As in 20261215130000_birth_date.sql: the three the profile needs to stay what
-- it is, and nothing more (its genres were part of the minimum once).
create or replace function public.profiles_keep_minimum()
returns trigger
language plpgsql
set search_path = public, pg_catalog
as $$
begin
  if old.completed_at is not null and new.completed_at is not null
     and (new.name is null or new.birth_date is null or new.city is null) then
    raise exception 'profile_field_required' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

comment on function public.profiles_keep_minimum() is
  'A complete profile keeps the three it needs: its name, its birth date and its city cannot be emptied. '
  'Everything else may go, genres included.';

-- ------------------------------------------------------------------- genres

-- None to three: a step she skipped stores no genre, and clearing the list
-- later is allowed like clearing any other bonus.
alter table public.profiles drop constraint profiles_genres_count;
alter table public.profiles
  add constraint profiles_genres_count
    check (genres is null or (cardinality(genres) <= 3 and array_position(genres, null) is null));

-- --------------------------------------------------------------- set_books

-- As in 20270307120000_book_lists.sql, without the three favourites a complete
-- profile had to keep: every list is none to ten, whatever the profile's state.
create or replace function public.set_books(p_kind text, p_items jsonb)
returns void
language plpgsql
security invoker
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_known jsonb;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_kind is null or p_kind not in ('top', 'hate', 'sub') then
    raise exception 'books_kind_unknown' using errcode = 'check_violation';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'books_items_invalid' using errcode = 'check_violation';
  end if;
  if jsonb_array_length(p_items) > 10 then
    raise exception 'books_too_many' using errcode = 'check_violation';
  end if;

  -- The covers she has, before the list is replaced.
  select coalesce(jsonb_agg(jsonb_build_object('title', b.title, 'author', b.author, 'cover', b.cover)), '[]'::jsonb)
    into v_known
    from public.books b
   where b.profile_id = v_uid and b.cover is not null;

  delete from public.books where profile_id = v_uid and kind = p_kind;

  insert into public.books (profile_id, kind, position, title, author, cover)
  select v_uid, p_kind, t.ord::smallint,
         coalesce(t.item ->> 'title', ''), t.item ->> 'author',
         coalesce(
           nullif(t.item ->> 'cover', ''),
           (select k.cover
              from jsonb_to_recordset(v_known) as k(title text, author text, cover text)
             where k.title = btrim(coalesce(t.item ->> 'title', ''))
               and k.author is not distinct from nullif(btrim(t.item ->> 'author'), '')
             limit 1))
  from jsonb_array_elements(p_items) with ordinality as t(item, ord);
end;
$$;

comment on function public.set_books(text, jsonb) is
  'Replaces the caller''s list of one kind (top|hate|sub) with p_items, a JSON array of up to ten '
  '{title, author?, cover?} in display order (cover: a path in the bucket `covers`; without one the cover she '
  'already has for that title and author stays). Any list may be empty. More than ten raises books_too_many. '
  'Atomic: on any error the old list stays.';

-- The minimum of three favourites goes with its rule (20270307120000_book_lists.sql).
drop trigger books_keep_minimum on public.books;
drop function public.books_keep_minimum();

comment on table public.books is
  'A member''s Lieblingsbücher (kind = top), up to ten she could not stand (kind = hate, Nicht meins) and up to '
  'ten lying unread for too long (kind = sub, SuB-Leichen), in order; any list may be empty. '
  'Replaced a list at a time through set_books().';
