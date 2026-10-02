-- The profile wizard's fields (spec 4.2; #7, #8, #9).
--
-- Everything a member fills in about herself lands on `profiles`, next to the
-- name she already has. What the database rules on here, rather than leaving
-- to the screens:
--
--   * the age range, against the current year, every time the year is written;
--   * the location: the client sends a city centre and the database stores a
--     point somewhere within ~2 km of it, so no client can ever put an exact
--     point on the map (spec 4.2, "jittered ±~2 km");
--   * the genre list, and the free-text genre only for "andere";
--   * which columns a member may write at all: `completed_at` is not one of
--     them any more (it becomes the database's judgement, see the completion
--     migration).
--
-- No phone number: it is asked for when a member shares it in a chat (spec
-- 4.4), never in the wizard, so it is not stored with the profile.

alter table public.profiles
  add column birth_year  smallint,
  add column city        text,
  add column lat         double precision,
  add column lng         double precision,
  add column genre       text,
  add column genre_other text,
  add column bio         text,
  add column avatar_path text,
  add column wizard_step text;

alter table public.profiles
  -- The real rule (18–99 this year) moves with the calendar, so it lives in the
  -- trigger below; a check constraint has to hold for every row forever and
  -- would turn a member's 100th birthday into a failed restore. This one only
  -- keeps nonsense out.
  add constraint profiles_birth_year_sane
    check (birth_year is null or birth_year between 1900 and 2200),
  add constraint profiles_city_len
    check (city is null or char_length(city) between 1 and 80),
  -- A city without its coordinates (or the other way round) is not a place on
  -- the map, so the three come and go together.
  add constraint profiles_location_complete
    check ((city is null) = (lat is null) and (lat is null) = (lng is null)),
  add constraint profiles_genre_known
    check (genre is null or genre in (
      'literarische-fiktion', 'klassiker', 'krimi-thriller', 'fantasy-sf', 'romance',
      'historischer-roman', 'sachbuch', 'biografie-memoir', 'lyrik', 'young-adult', 'andere')),
  add constraint profiles_genre_other_required
    check ((genre_other is not null) = coalesce(genre = 'andere', false)),
  add constraint profiles_genre_other_len
    check (genre_other is null or char_length(genre_other) between 1 and 40),
  add constraint profiles_bio_len
    check (bio is null or char_length(bio) <= 300),
  -- Only ever a photo in the member's own folder of the avatars bucket.
  add constraint profiles_avatar_own
    check (avatar_path is null or avatar_path like id::text || '/%'),
  add constraint profiles_wizard_step_known
    check (wizard_step is null or wizard_step in
      ('about', 'photo', 'weekends-genre', 'top', 'hate', 'bio'));

comment on column public.profiles.birth_year is
  'Shown as age = current year − birth_year (spec 9: exactly). Must make the member 18–99 in the year it is written.';
comment on column public.profiles.city is
  'Display name of the city the member picked from the search (Photon), e.g. "Freiburg im Breisgau".';
comment on column public.profiles.lat is
  'Jittered: the client sends the city centre, the profiles_prepare trigger stores a random point within ~2 km of it.';
comment on column public.profiles.lng is
  'Jittered together with lat. The exact centre the client sent is never stored.';
comment on column public.profiles.genre is
  'Favourite genre, a key from a fixed list; the German labels live in the web copy module.';
comment on column public.profiles.genre_other is
  'The member''s own genre, required exactly when genre = ''andere''. Cleared when another genre is picked.';
comment on column public.profiles.avatar_path is
  'Object path in the avatars bucket, always {user_id}/…; null for the initials fallback.';
comment on column public.profiles.wizard_step is
  'The furthest wizard step the member has moved past, saved or skipped. Never moves backwards. '
  'With the data itself it says where the wizard resumes (web/app/data/README.md).';

-- ------------------------------------------------------------------- jitter

-- A uniformly random point in a disc of `p_radius_km` around the given one.
-- sqrt() on the radius is what makes it uniform over the area rather than
-- crowding the centre. Degrees of longitude shrink towards the poles, hence the
-- cosine; at Germany's latitudes a degree of latitude is ~111 km.
create or replace function public.jitter_point(
  p_lat double precision, p_lng double precision, p_radius_km double precision default 2,
  out lat double precision, out lng double precision)
language plpgsql
volatile
set search_path = public, pg_catalog
as $$
declare
  r     double precision := p_radius_km * sqrt(random());
  theta double precision := 2 * pi() * random();
begin
  lat := p_lat + (r * cos(theta)) / 111.32;
  lng := p_lng + (r * sin(theta)) / (111.32 * cos(radians(p_lat)));
end;
$$;

comment on function public.jitter_point(double precision, double precision, double precision) is
  'Random point uniformly within p_radius_km of the input. Used by profiles_prepare; never stores its input.';

revoke all on function public.jitter_point(double precision, double precision, double precision)
  from public, anon, authenticated;

-- ------------------------------------------------------------ write rules

-- One trigger for everything a write to a profile has to go through, so the
-- order is readable in one place: tidy the text, judge the year, move the pin.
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

  -- The free-text genre belongs to "andere" only; switching away drops it, so
  -- the client does not have to remember to.
  if new.genre is distinct from 'andere' then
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

create trigger profiles_prepare
  before insert or update on public.profiles
  for each row execute function public.profiles_prepare();

-- ------------------------------------------------------------- privileges

-- Until now a member could update every column of her row, which was fine while
-- the row was a name. It now carries `completed_at`, which unlocks the map and
-- the inbox and is the database's to set (complete_profile()), so the update
-- grant names the columns a member edits and nothing else. A write to any other
-- column is refused on privilege, before RLS is consulted.
--
-- The rest is Supabase's default privileges (every table in `public` arrives
-- with everything granted to anon and authenticated), pared back to what is
-- meant: a visitor reaches no profile at all, a member never inserts one (the
-- signup trigger does) and never truncates the table.
revoke all on public.profiles from anon;
revoke insert, update, truncate, references, trigger on public.profiles from authenticated;

grant update (name, birth_year, city, lat, lng, genre, genre_other, bio, avatar_path, wizard_step)
  on public.profiles to authenticated;
