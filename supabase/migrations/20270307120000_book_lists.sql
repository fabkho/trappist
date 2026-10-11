-- Lieblingsbücher 3–10, Nicht meins and SuB-Leichen 0–10 (test round 4).
--
-- Until now a list held at most three books and a complete profile needed one
-- favourite. Now:
--
--   top  (Lieblingsbücher)  3 to 10; a complete profile keeps at least three
--   hate (Nicht meins)      0 to 10
--   sub  (SuB-Leichen)      0 to 10
--
-- Nothing stored changes: a list of three still fits, and a profile that was
-- completed with fewer than three favourites stays complete (profile_missing()
-- only asks of a profile that is not complete yet). The rule bites when she
-- edits the list: set_books('top', …) and deleting a favourite directly leave a
-- complete profile with at least three, or are refused with top_books_required.

-- ------------------------------------------------------------- the places

alter table public.books drop constraint books_position_range;
alter table public.books add constraint books_position_range check (position between 1 and 10);

comment on table public.books is
  'A member''s Lieblingsbücher (kind = top, 3 to 10 once her profile is complete), up to ten she could not stand '
  '(kind = hate, Nicht meins) and up to ten lying unread for too long (kind = sub, SuB-Leichen), in order. '
  'Replaced a list at a time through set_books().';

-- ------------------------------------------------------------ set_books

-- As in 20270126120000_book_covers.sql, with ten places and three required favourites.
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

  -- A complete profile keeps at least three favourites. Before it is complete
  -- the list may be shorter (the wizard saves as she goes); complete_profile()
  -- asks for three.
  if p_kind = 'top' and jsonb_array_length(p_items) < 3
     and exists (select 1 from public.profiles where id = v_uid and completed_at is not null) then
    raise exception 'top_books_required' using errcode = 'check_violation';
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
  'already has for that title and author stays). A complete profile keeps at least three favourites (top): '
  'fewer raises top_books_required. More than ten raises books_too_many. Atomic: on any error the old list stays.';

-- ------------------------------------------------------- the minimum of three

-- As in 20261010140000_profile_completion.sql: three favourites rather than one.
create or replace function public.books_keep_minimum()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if old.kind = 'top'
     and exists (select 1 from public.profiles where id = old.profile_id and completed_at is not null)
     and (select count(*) from public.books where profile_id = old.profile_id and kind = 'top') < 3 then
    raise exception 'top_books_required' using errcode = 'check_violation';
  end if;
  return null;
end;
$$;

-- As in 20261231120000_weekends_from_invites.sql, with three favourites for a
-- profile that is not complete yet (one that is stays complete: nothing stored
-- is taken back).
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
    case when p.city is null or p.lat is null or p.lng is null then 'city' end,
    case when p.genres is null or cardinality(p.genres) = 0 then 'genres' end,
    case when 'andere' = any(p.genres) and p.genre_other is null then 'genre_other' end,
    case when p.completed_at is null
              and (select count(*) from public.books b where b.profile_id = p.id and b.kind = 'top') < 3
         then 'top_books'
         when p.completed_at is not null
              and not exists (select 1 from public.books b where b.profile_id = p.id and b.kind = 'top')
         then 'top_books' end
  ], null)
  from public.profiles p
  where p.id = p_id;
$$;

comment on function public.profile_missing(uuid) is
  'Keys of the required fields a profile still lacks: name, birth_date, city, genres, genre_other, top_books '
  '(fewer than three Lieblingsbücher; a profile completed earlier with fewer keeps its completion and is only '
  'missing them when it has none). Weekends are not among them: they come from invite codes and the Orga. '
  'Empty when complete enough to be completed; null when there is no such profile.';

revoke all on function public.profile_missing(uuid) from public, anon, authenticated;
