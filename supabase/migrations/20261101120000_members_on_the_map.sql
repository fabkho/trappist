-- Members on the map and one member's profile sheet (spec 4.3; #10, #11, #12, #13).
--
-- Two read paths for a complete member, and the one rule both of them, the
-- profile gate and the connection requests ask: may the caller see this member?
--
--   * member_visible(id) — that rule. Today: both the caller and the member have
--     a complete profile. Blocks (#19, M4) join here and nowhere else: the gate
--     policies on profiles, books and profile_weekends, map_members(),
--     member_profile() and request_connection() all go through it.
--   * map_members() — every member she may see, herself included (is_me), in
--     one call: what a marker and the weekend filter need, nothing more.
--   * member_profile(id) — what the profile sheet shows of one member: never an
--     `accounts` field and never anything the sheet does not draw.
--
-- Both are security definer and apply member_visible() themselves rather than
-- leaning on RLS: through RLS an admin would see unfinished profiles on her
-- map (`profiles_admin_all`), and a member would miss the titles of weekends
-- the organizer has since retired (`weekends_select_active`).

-- ------------------------------------------------------------ member_visible

create or replace function public.member_visible(p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  -- One rule, read from the caller's side. Blocked/blocking pairs (#19) are
  -- added to this expression, and every read path follows.
  select public.profile_is_complete(auth.uid()) and public.profile_is_complete(p_id);
$$;

comment on function public.member_visible(uuid) is
  'Whether the caller may see member p_id as a member: both profiles complete (spec 4.1 U5). '
  'The one place the gate is decided; blocks (#19) join here. True for herself once she is complete. '
  'Takes no viewer argument on purpose: nobody can ask it about a pair she is not part of.';

revoke all on function public.member_visible(uuid) from public, anon;
grant execute on function public.member_visible(uuid) to authenticated;

-- The gate policies from 20261010150000_profile_gate.sql, same meaning, now
-- spelled through member_visible() so the block rule lands in all three at once.
-- Her own rows stay readable whatever her state: the wizard reads them.

drop policy profiles_select_gated on public.profiles;
create policy profiles_select_gated on public.profiles
  for select to authenticated using (id = (select auth.uid()) or public.member_visible(id));

drop policy books_select_gated on public.books;
create policy books_select_gated on public.books
  for select to authenticated using (profile_id = (select auth.uid()) or public.member_visible(profile_id));

drop policy profile_weekends_select_gated on public.profile_weekends;
create policy profile_weekends_select_gated on public.profile_weekends
  for select to authenticated using (profile_id = (select auth.uid()) or public.member_visible(profile_id));

-- --------------------------------------------------------------------- ages

-- Age as the app shows it (spec 9: exactly), the same sum as `ageFrom` in the
-- web data layer: this year (in Germany) minus the birth year.
create or replace function public.age_from(p_birth_year integer)
returns integer
language sql
stable
set search_path = public, pg_catalog
as $$
  select extract(year from now() at time zone 'Europe/Berlin')::integer - p_birth_year;
$$;

comment on function public.age_from(integer) is
  'This year (Europe/Berlin) minus the birth year: the age the app shows. Null for null.';

revoke all on function public.age_from(integer) from public, anon;
grant execute on function public.age_from(integer) to authenticated;

-- --------------------------------------------------------------- map_members

create or replace function public.map_members()
returns table (
  id          uuid,
  name        text,
  age         integer,
  city        text,
  lat         double precision,
  lng         double precision,
  avatar_path text,
  updated_at  timestamptz,
  weekend_ids uuid[],
  is_me       boolean
)
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  -- A member who has not finished sees nobody, herself included: member_visible()
  -- is false for every row while her own profile is not complete, and the map
  -- is locked for her anyway (spec 4.1 U5).
  select p.id, p.name, public.age_from(p.birth_year), p.city, p.lat, p.lng,
         p.avatar_path, p.updated_at,
         -- Every weekend she is linked to, retired ones included: the filter
         -- chips offer active weekends only, so a retired id simply matches no chip.
         coalesce((select array_agg(pw.weekend_id order by pw.weekend_id)
                     from public.profile_weekends pw
                    where pw.profile_id = p.id), '{}'::uuid[]),
         p.id = auth.uid()
    from public.profiles p
   where public.member_visible(p.id)
   order by p.name, p.id;
$$;

comment on function public.map_members() is
  'Every member the caller may see (member_visible), herself included as is_me: id, name, age, city, '
  'the jittered lat/lng, avatar_path (+ updated_at as its version), weekend_ids. Empty while her own '
  'profile is not complete. Never an accounts field.';

revoke all on function public.map_members() from public, anon;
grant execute on function public.map_members() to authenticated;

-- ------------------------------------------------------------- member_profile

create or replace function public.member_profile(p_id uuid)
returns table (
  id             uuid,
  name           text,
  age            integer,
  city           text,
  avatar_path    text,
  updated_at     timestamptz,
  weekend_titles text[],
  genres         text[],
  genre_other    text,
  top_books      jsonb,
  hate_books     jsonb,
  bio            text
)
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select p.id, p.name, public.age_from(p.birth_year), p.city, p.avatar_path, p.updated_at,
         -- Titles straight from the catalogue, retired weekends included: she
         -- went there, whether or not the wizard still offers it. Newest first,
         -- like the wizard's list.
         coalesce((select array_agg(w.title order by w.starts_on desc, w.title)
                     from public.profile_weekends pw
                     join public.weekends w on w.id = pw.weekend_id
                    where pw.profile_id = p.id), '{}'::text[]),
         coalesce(p.genres, '{}'::text[]),
         p.genre_other,
         coalesce((select jsonb_agg(jsonb_build_object('title', b.title, 'author', b.author) order by b.position)
                     from public.books b
                    where b.profile_id = p.id and b.kind = 'top'), '[]'::jsonb),
         coalesce((select jsonb_agg(jsonb_build_object('title', b.title, 'author', b.author) order by b.position)
                     from public.books b
                    where b.profile_id = p.id and b.kind = 'hate'), '[]'::jsonb),
         p.bio
    from public.profiles p
   where p.id = p_id
     -- Her own profile is always hers; anybody else's only through the gate.
     and (p.id = auth.uid() or public.member_visible(p.id));
$$;

comment on function public.member_profile(uuid) is
  'What the profile sheet shows of one member: name, age, city, avatar_path (+ updated_at), weekend titles, '
  'genres (+ genre_other), top and hate books [{title, author}] in order, bio. No row when the caller may '
  'not see her (member_visible) — indistinguishable from no such member. Never an accounts field, no phone.';

revoke all on function public.member_profile(uuid) from public, anon;
grant execute on function public.member_profile(uuid) to authenticated;
