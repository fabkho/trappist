-- Favourite genre becomes "up to three genres" (spec 4.2 row 5).
--
-- `profiles.genre` (one key) is replaced by `profiles.genres` (an array of one
-- to three distinct keys). The free-text wording stays a single column: it is
-- required exactly when 'andere' is among the genres, and dropped otherwise.
--
-- Existing rows keep what they chose: genres = array[genre]. A profile that
-- never picked a genre keeps null, i.e. "not asked yet" (the same as before).

alter table public.profiles
  add column genres text[];

update public.profiles set genres = array[genre] where genre is not null;

-- genre_other_required mentions `genre`; it and the key list go with the column,
-- named here only so nothing is left to guess.
alter table public.profiles
  drop constraint profiles_genre_other_required,
  drop constraint profiles_genre_known;

alter table public.profiles
  drop column genre;

-- A check constraint cannot hold a subquery, hence the helper. Immutable: it
-- only looks at its argument.
create or replace function public.genres_are_distinct(p_genres text[])
returns boolean
language sql
immutable
set search_path = public, pg_catalog
as $$
  select cardinality(p_genres) = (select count(distinct g) from unnest(p_genres) as g);
$$;

comment on function public.genres_are_distinct(text[]) is
  'Whether no key appears twice. For profiles_genres_distinct.';

revoke all on function public.genres_are_distinct(text[]) from public, anon;
grant execute on function public.genres_are_distinct(text[]) to authenticated;

alter table public.profiles
  -- One to three, and no null among them. An empty array is not "no genre"
  -- (that is null, before she has chosen): it is refused.
  add constraint profiles_genres_count
    check (genres is null or (cardinality(genres) between 1 and 3 and array_position(genres, null) is null)),
  add constraint profiles_genres_known
    check (genres is null or genres <@ array[
      'literarische-fiktion', 'klassiker', 'krimi-thriller', 'fantasy-sf', 'romance',
      'historischer-roman', 'sachbuch', 'biografie-memoir', 'lyrik', 'young-adult', 'andere']),
  add constraint profiles_genres_distinct
    check (genres is null or public.genres_are_distinct(genres)),
  add constraint profiles_genre_other_required
    check ((genre_other is not null) = coalesce('andere' = any(genres), false));

comment on column public.profiles.genres is
  'Favourite genres: one to three distinct keys from a fixed list; the German labels live in the web copy module. '
  'Null until she has chosen.';
comment on column public.profiles.genre_other is
  'The member''s own genre, required exactly when genres contains ''andere''. Cleared when ''andere'' is not picked.';

-- The grant went with the old column; the member edits the new one.
grant update (genres) on public.profiles to authenticated;

-- ------------------------------------------------------------- write rules

-- profiles_prepare as before, with the free-text rule asking about the list.
create or replace function public.profiles_prepare()
returns trigger
language plpgsql
-- Definer only so it may call jitter_point(), which is not the API's to call.
security definer
set search_path = public, pg_catalog
as $$
declare
  steps constant text[] := array['about', 'photo', 'weekends-genre', 'top', 'hate', 'bio'];
  this_year integer := extract(year from now() at time zone 'Europe/Berlin')::integer;
  moved record;
begin
  -- Blank is absent. A form that sends "" for an untouched field must not
  -- store an empty string the constraints then have to argue about.
  new.name        := nullif(btrim(new.name), '');
  new.city        := nullif(btrim(new.city), '');
  new.genre_other := nullif(btrim(new.genre_other), '');
  new.bio         := nullif(btrim(new.bio), '');

  -- The free-text genre belongs to "andere" only; dropping that choice drops
  -- the wording, so the client does not have to remember to.
  if not coalesce('andere' = any(new.genres), false) then
    new.genre_other := null;
  end if;

  -- Judged when written, against the year it is written in: a member who was
  -- 99 last year is not locked out of editing her bio by her birthday.
  if new.birth_year is not null
     and (tg_op = 'INSERT' or new.birth_year is distinct from old.birth_year)
     and (this_year - new.birth_year) not between 18 and 99 then
    raise exception 'birth_year_out_of_range' using errcode = 'check_violation';
  end if;

  -- The pin. Re-sending the stored (already jittered) point is a no-op, so a
  -- form that writes back what it read does not walk the pin around; anything
  -- else is taken as a centre and jittered afresh around it.
  if new.lat is not null and new.lng is not null
     and (tg_op = 'INSERT' or new.lat is distinct from old.lat or new.lng is distinct from old.lng) then
    -- Generous on purpose (Germany is ~47.27–55.06 N, 5.87–15.04 E): a border
    -- town's centre must pass, a point in Vienna or Paris must not.
    if new.lat not between 47.0 and 55.3 or new.lng not between 5.5 and 15.5 then
      raise exception 'location_outside_germany' using errcode = 'check_violation';
    end if;
    moved := public.jitter_point(new.lat, new.lng);
    -- Six decimals (~0.1 m) is far finer than the jitter and short enough to
    -- survive a round trip as text (the API prints floats with 15 significant
    -- digits), so what a client reads back compares equal when written back.
    new.lat := round(moved.lat::numeric, 6)::double precision;
    new.lng := round(moved.lng::numeric, 6)::double precision;
  end if;

  -- The wizard only ever moves forward: passing an earlier step again (editing
  -- it from a later one) does not forget that later steps were passed. A step
  -- that is not one is left for profiles_wizard_step_known to refuse.
  if tg_op = 'UPDATE' and old.wizard_step is not null
     and (new.wizard_step is null
          or array_position(steps, new.wizard_step) < array_position(steps, old.wizard_step)) then
    new.wizard_step := old.wizard_step;
  end if;

  return new;
end;
$$;

-- --------------------------------------------------------------- completion

create or replace function public.profile_missing(p_id uuid)
returns text[]
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select array_remove(array[
    case when p.name is null then 'name' end,
    case when p.birth_year is null then 'birth_year' end,
    case when p.city is null or p.lat is null or p.lng is null then 'city' end,
    case when p.genres is null or cardinality(p.genres) = 0 then 'genres' end,
    case when 'andere' = any(p.genres) and p.genre_other is null then 'genre_other' end,
    case when not exists (select 1 from public.profile_weekends w where w.profile_id = p.id)
         then 'weekends' end,
    case when not exists (select 1 from public.books b where b.profile_id = p.id and b.kind = 'top')
         then 'top_books' end
  ], null)
  from public.profiles p
  where p.id = p_id;
$$;

comment on function public.profile_missing(uuid) is
  'Keys of the required fields a profile still lacks: name, birth_year, city, genres, genre_other, '
  'weekends, top_books. Empty when complete enough to be completed; null when there is no such profile.';

create or replace function public.profiles_keep_minimum()
returns trigger
language plpgsql
set search_path = public, pg_catalog
as $$
begin
  if old.completed_at is not null and new.completed_at is not null
     and (new.name is null or new.birth_year is null or new.city is null
          or new.genres is null or cardinality(new.genres) = 0) then
    raise exception 'profile_field_required' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
