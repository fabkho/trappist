-- Lieblings-Serien & Filme like the books: a row per title, found in TMDB (test round 6, r6-tmdb).
--
-- Until now a member named up to three series or films as free text (profiles.top_screens) and a poster
-- was looked up by title (screen_posters). Now:
--
--   public.screens   one row per title, in her order: title, kind (movie | tv), tmdb_id, year, poster
--                    (the path of OUR copy of the poster in the bucket `covers`, screens/<hash>.jpg: the
--                    Edge Function `screens` fetches it from TMDB once, the phone never talks to TMDB).
--                    The section is optional and stays so: none, or three to ten (set_screens refuses one
--                    or two, unless the list is the one she already has: a title list kept from before
--                    stays editable elsewhere). A title may have no tmdb_id: what she typed as it is, and
--                    every title backfilled from the old free text.
--   set_screens()    replaces the list atomically; the only way a member writes rows (no insert/update/
--                    delete grant), so 0 or 3-10 and "distinct" hold for every writer.
--
-- Expand, then contract. profiles.top_screens (and screen_posters, screen_covers(), the `screens` mode of the
-- Edge Function `books`) stay for now, for the app a member still has cached after a deploy (a PWA updates a
-- visit later): top_screens is a mirror of the titles (written by set_screens), and a write to it by that old
-- app turns into rows again (profiles_screens_from_legacy: the titles she already has keep their TMDB data).
-- The follow-up that drops all of it is listed in docs/parity.md ("Serien & Filme (TMDB)").
--
-- Everything that read top_screens by title now reads the rows: member_profile (+ screens), admin_member
-- (+ screens), export_my_data (+ screens, top_screen_covers from the rows) and matching_sides (a TMDB title
-- is the same title for two members by its id, a typed one by its folded title, see below).
--
-- The posters already known by title (screen_posters) are carried over into the backfilled rows.

-- ---------------------------------------------------------------- the table

create table public.screens (
  id         uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles on delete cascade,
  position   smallint not null,
  title      text not null,
  kind       text,
  tmdb_id    integer,
  year       smallint,
  poster     text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint screens_position_range check (position between 1 and 10),
  constraint screens_title_len check (char_length(title) between 1 and 120),
  constraint screens_kind_known check (kind is null or kind in ('movie', 'tv')),
  constraint screens_tmdb_pair check ((kind is null) = (tmdb_id is null)),
  constraint screens_tmdb_id_range check (tmdb_id is null or tmdb_id > 0),
  constraint screens_year_range check (year is null or year between 1850 and 2200),
  constraint screens_poster_path check (poster is null or poster ~ '^screens/[0-9a-f]{32}\.(jpg|png|webp)$'),
  constraint screens_one_per_slot unique (profile_id, position)
);

comment on table public.screens is
  'A member''s Lieblings-Serien & Filme (none, or three to ten), in order: title, kind (movie | tv) and tmdb_id of '
  'the TMDB entry she picked (both null for a title typed as it is), year, and poster, the path of our copy in the '
  'bucket `covers` (screens/<32 hex>.jpg|png|webp). Read as her own through RLS, by others through member_profile(); '
  'replaced a list at a time through set_screens(), never written directly. A title typed without TMDB data stays one: '
  'matching compares those by their folded title.';
comment on column public.screens.poster is
  'The path of our copy of the poster in the public bucket `covers`, stored by the Edge Function `screens` when the '
  'member picks a suggestion (or by its backfill). Null: none, the app draws a cloth.';

create trigger screens_touch_updated_at
  before update on public.screens
  for each row execute function public.touch_updated_at();

alter table public.screens enable row level security;
revoke all on public.screens from public, anon, authenticated;
grant select on public.screens to authenticated;

create policy screens_select_own on public.screens
  for select to authenticated using (profile_id = auth.uid());

-- ---------------------------------------------------------------- identity

-- What makes two entries of one list the same title: the TMDB entry, else the folded title.
create or replace function public.screen_identity(p_title text, p_kind text, p_tmdb_id integer)
returns text
language sql
immutable
set search_path = public, pg_catalog
as $$
  select case when p_tmdb_id is not null then 'tmdb:' || p_kind || ':' || p_tmdb_id
              else 'title:' || public.screen_key(p_title) end;
$$;

revoke all on function public.screen_identity(text, text, integer) from public, anon;
grant execute on function public.screen_identity(text, text, integer) to authenticated, service_role;

-- --------------------------------------------------------- the old text array

-- profiles.top_screens mirrors the titles of the rows (the old app reads it; see the top of this file).
-- Up to ten of them now; they are distinct (set_screens refuses a title twice).
alter table public.profiles drop constraint profiles_top_screens_valid;
alter table public.profiles
  add constraint profiles_top_screens_valid check (public.text_list_ok(top_screens, 10, 120));

comment on column public.profiles.top_screens is
  'DEPRECATED, a mirror of the titles in public.screens (written by set_screens()), kept for the app a member still has '
  'cached; a write to it by that app turns into screens rows. Read public.screens. Dropped by the follow-up migration.';

-- The mirror, written by set_screens() and the legacy trigger below; the flag keeps the trigger from answering it.
create or replace function public.screens_refresh_mirror(p_profile uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_titles text[];
begin
  select array_agg(s.title order by s.position) into v_titles from public.screens s where s.profile_id = p_profile;
  perform set_config('trappist.screens_sync', 'on', true);
  update public.profiles p set top_screens = v_titles
   where p.id = p_profile and p.top_screens is distinct from v_titles;
  perform set_config('trappist.screens_sync', 'off', true);
end;
$$;

revoke all on function public.screens_refresh_mirror(uuid) from public, anon, authenticated;

-- A write to profiles.top_screens that is not the mirror's own (the cached old app): rows again. A title she
-- already has keeps its kind, TMDB id, year and poster; new ones are plain titles.
create or replace function public.profiles_screens_from_legacy()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_known jsonb;
begin
  if coalesce(current_setting('trappist.screens_sync', true), '') = 'on' then
    return null;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('title', s.title, 'kind', s.kind, 'tmdb_id', s.tmdb_id,
                                               'year', s.year, 'poster', s.poster)), '[]'::jsonb)
    into v_known
    from public.screens s where s.profile_id = new.id;
  delete from public.screens where profile_id = new.id;
  insert into public.screens (profile_id, position, title, kind, tmdb_id, year, poster)
  select new.id, t.ord::smallint, t.title, k.kind, k.tmdb_id, k.year,
         coalesce(k.poster, (select sp.cover from public.screen_posters sp where sp.title_key = public.screen_key(t.title)))
    from unnest(coalesce(new.top_screens, '{}'::text[])) with ordinality as t(title, ord)
    left join lateral (
      select kk.kind, kk.tmdb_id, kk.year, kk.poster
        from jsonb_to_recordset(v_known) as kk(title text, kind text, tmdb_id integer, year smallint, poster text)
       where public.screen_key(kk.title) = public.screen_key(t.title)
       limit 1) k on true;
  return null;
end;
$$;

revoke all on function public.profiles_screens_from_legacy() from public, anon, authenticated;

create trigger profiles_screens_from_legacy_update
  after update of top_screens on public.profiles
  for each row when (old.top_screens is distinct from new.top_screens)
  execute function public.profiles_screens_from_legacy();
create trigger profiles_screens_from_legacy_insert
  after insert on public.profiles
  for each row when (new.top_screens is not null)
  execute function public.profiles_screens_from_legacy();

-- The old app has a poster stored by title (store_screen_poster, from the Edge Function `books`) after it wrote the
-- titles: the rows that are still plain titles get it too, so another member's sheet shows it.
create or replace function public.store_screen_poster(p_title text, p_cover text)
returns void
language sql
security definer
set search_path = public, pg_catalog
as $$
  insert into public.screen_posters (title_key, cover, checked_at)
  values (public.screen_key(p_title), p_cover, now())
  on conflict (title_key) do update
    set cover = coalesce(excluded.cover, public.screen_posters.cover),
        checked_at = excluded.checked_at;
  update public.screens
     set poster = p_cover
   where p_cover is not null and poster is null and tmdb_id is null
     and public.screen_key(title) = public.screen_key(p_title);
$$;

-- ----------------------------------------------------------------- backfill

-- Her titles so far, in her order, with the poster the title already had (screen_posters, by title).
insert into public.screens (profile_id, position, title, poster)
select p.id, t.ord::smallint, t.title, sp.cover
  from public.profiles p
  cross join lateral unnest(p.top_screens) with ordinality as t(title, ord)
  left join public.screen_posters sp on sp.title_key = public.screen_key(t.title)
 where p.top_screens is not null
   and t.ord <= 10;

-- ------------------------------------------------------------- set_screens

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
  v_current text[];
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

  select coalesce(array_agg(public.screen_identity(s.title, s.kind, s.tmdb_id) order by s.position), '{}'::text[])
    into v_current
    from public.screens s where s.profile_id = v_uid;

  -- None, or three to ten: one or two is refused, unless it is the list she has (a list kept from before
  -- stays as it is while she edits something else).
  if coalesce(cardinality(v_keys), 0) between 1 and 2 and v_keys is distinct from v_current then
    raise exception 'screens_min_three' using errcode = 'check_violation';
  end if;

  -- The posters she has, before the list is replaced.
  select coalesce(jsonb_agg(jsonb_build_object('key', public.screen_identity(s.title, s.kind, s.tmdb_id), 'poster', s.poster)), '[]'::jsonb)
    into v_known
    from public.screens s where s.profile_id = v_uid and s.poster is not null;

  delete from public.screens where profile_id = v_uid;

  insert into public.screens (profile_id, position, title, kind, tmdb_id, year, poster)
  select v_uid, t.ord::smallint, btrim(coalesce(t.item ->> 'title', '')),
         nullif(t.item ->> 'kind', ''), nullif(t.item ->> 'tmdb_id', '')::integer, nullif(t.item ->> 'year', '')::smallint,
         coalesce(
           nullif(t.item ->> 'poster', ''),
           (select k.poster
              from jsonb_to_recordset(v_known) as k(key text, poster text)
             where k.key = public.screen_identity(btrim(coalesce(t.item ->> 'title', '')), nullif(t.item ->> 'kind', ''),
                                                  nullif(t.item ->> 'tmdb_id', '')::integer)
             limit 1))
    from jsonb_array_elements(p_items) with ordinality as t(item, ord);

  perform public.screens_refresh_mirror(v_uid);
end;
$$;

comment on function public.set_screens(jsonb) is
  'Replaces the caller''s Serien & Filme with p_items, a JSON array of up to ten {title, kind?, tmdb_id?, year?, '
  'poster?} in display order (kind and tmdb_id together or not at all; poster: a path in the bucket `covers`, '
  'without one the poster she already has for that entry stays). None, or three to ten: one or two raises '
  'screens_min_three, unless it is the list she has. The same entry or title twice raises screens_duplicate, more '
  'than ten screens_too_many. Atomic: on any error the old list stays. Also refreshes the profiles.top_screens mirror.';

revoke all on function public.set_screens(jsonb) from public, anon;
grant execute on function public.set_screens(jsonb) to authenticated;

-- -------------------------------------------------------- for the function

-- The Edge Function's alone (service role), as the cover functions of 20270126120000_book_covers.sql: the
-- backfill's loop asks which titles still lack a TMDB entry and attaches one.
create or replace function public.screens_todo(p_limit integer, p_offset integer default 0)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select jsonb_build_object(
    'screens', coalesce((
      select jsonb_agg(x.title order by x.title)
        from (select d.title
                from (select distinct on (public.screen_key(s.title)) s.title
                        from public.screens s
                       where s.tmdb_id is null
                       order by public.screen_key(s.title), s.title) d
               order by d.title
               limit greatest(p_limit, 0) offset greatest(p_offset, 0)) x), '[]'::jsonb),
    'total', (select count(distinct public.screen_key(s.title)) from public.screens s where s.tmdb_id is null));
$$;

-- Gives every one of her typed titles that matches p_title (folded) the TMDB entry, once per profile.
create or replace function public.attach_screen_tmdb(
  p_title text, p_kind text, p_tmdb_id integer, p_year integer, p_name text, p_poster text)
returns integer
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_count integer;
begin
  update public.screens s
     set kind = p_kind, tmdb_id = p_tmdb_id, year = p_year, title = left(coalesce(nullif(btrim(p_name), ''), s.title), 120),
         poster = coalesce(p_poster, s.poster)
   where s.tmdb_id is null
     and public.screen_key(s.title) = public.screen_key(p_title)
     and not exists (select 1 from public.screens o
                      where o.profile_id = s.profile_id and o.id <> s.id and o.tmdb_id = p_tmdb_id and o.kind = p_kind)
     and not exists (select 1 from public.screens o
                      where o.profile_id = s.profile_id and o.id <> s.id
                        and public.screen_key(o.title) = public.screen_key(coalesce(nullif(btrim(p_name), ''), s.title)));
  get diagnostics v_count = row_count;
  perform public.screens_refresh_mirror(x.profile_id) from (select distinct profile_id from public.screens where tmdb_id = p_tmdb_id and kind = p_kind) x;
  return v_count;
end;
$$;

revoke all on function public.screens_todo(integer, integer) from public, anon, authenticated;
revoke all on function public.attach_screen_tmdb(text, text, integer, integer, text, text) from public, anon, authenticated;
grant execute on function public.screens_todo(integer, integer) to service_role;
grant execute on function public.attach_screen_tmdb(text, text, integer, integer, text, text) to service_role;

comment on function public.screens_todo(integer, integer) is 'Service role: the titles (one per folded title, at most p_limit from p_offset) that have no TMDB entry yet, and how many there are.';
comment on function public.attach_screen_tmdb(text, text, integer, integer, text, text) is 'Service role: the TMDB entry (kind, id, year, its title and poster path) for every typed title that matches p_title; a profile that has the entry or the title already is left alone.';

-- ------------------------------------------------------------ member_profile

-- As in 20270309120000_weekends_volume.sql, plus `screens` (the rows); top_screens and top_screen_covers stay for the
-- app cached from before, the covers now from the rows.
drop function public.member_profile(uuid);

create function public.member_profile(p_id uuid)
returns table (
  id             uuid,
  name           text,
  age            integer,
  city           text,
  avatar_path    text,
  updated_at     timestamptz,
  weekend_volumes integer[],
  genres         text[],
  genre_other    text,
  top_books      jsonb,
  hate_books     jsonb,
  bio            text,
  is_host        boolean,
  sub_books      jsonb,
  top_screens    text[],
  reading_language text,
  drinks         text[],
  drink_other    text,
  emojis         text[],
  hobbies        text[],
  hobby_other    text,
  top_screen_covers text[],
  job            text,
  birthday       text,
  screens        jsonb
)
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select p.id, p.name, public.age_from(p.birth_date), p.city, p.avatar_path, p.updated_at,
         coalesce((select array_agg(w.volume order by w.volume)
                     from public.profile_weekends pw
                     join public.weekends w on w.id = pw.weekend_id
                    where pw.profile_id = p.id), '{}'::integer[]),
         coalesce(p.genres, '{}'::text[]),
         p.genre_other,
         coalesce((select jsonb_agg(jsonb_build_object('title', b.title, 'author', b.author, 'cover', b.cover) order by b.position)
                     from public.books b
                    where b.profile_id = p.id and b.kind = 'top'), '[]'::jsonb),
         coalesce((select jsonb_agg(jsonb_build_object('title', b.title, 'author', b.author, 'cover', b.cover) order by b.position)
                     from public.books b
                    where b.profile_id = p.id and b.kind = 'hate'), '[]'::jsonb),
         p.bio,
         coalesce((select a.is_host from public.accounts a where a.id = p.id), false),
         coalesce((select jsonb_agg(jsonb_build_object('title', b.title, 'author', b.author, 'cover', b.cover) order by b.position)
                     from public.books b
                    where b.profile_id = p.id and b.kind = 'sub'), '[]'::jsonb),
         coalesce(p.top_screens, '{}'::text[]),
         p.reading_language,
         coalesce(p.drinks, '{}'::text[]),
         p.drink_other,
         coalesce(p.emojis, '{}'::text[]),
         coalesce(p.hobbies, '{}'::text[]),
         p.hobby_other,
         coalesce((select array_agg(s.poster order by s.position) from public.screens s where s.profile_id = p.id), '{}'::text[]),
         p.job,
         to_char(p.birth_date, 'MM-DD'),
         coalesce((select jsonb_agg(jsonb_build_object('title', s.title, 'kind', s.kind, 'tmdb_id', s.tmdb_id,
                                                       'year', s.year, 'poster', s.poster) order by s.position)
                     from public.screens s where s.profile_id = p.id), '[]'::jsonb)
    from public.profiles p
   where p.id = p_id
     and (p.id = auth.uid() or public.member_visible(p.id));
$$;

comment on function public.member_profile(uuid) is
  'What the profile sheet shows of one member: name, age (never the date), city, avatar_path (+ updated_at), '
  'the volumes she was at (their numbers, ascending; the weekend titles stay with the Orga), genres (+ genre_other), top and hate books [{title, author, cover}] in order, bio, is_host (the '
  'Gastgeberin), and "Mehr über dich": sub_books [{title, author, cover}], screens [{title, kind, tmdb_id, year, poster}] '
  '(her Serien & Filme in order; poster is a path in the bucket `covers` or null) and, for the app cached from before, '
  'top_screens (+ top_screen_covers: the poster path of each in the same order, null for none), reading_language, drinks '
  '(+ drink_other), emojis, hobbies (+ hobby_other); empty lists and null when not given; job (her Beruf, null when '
  'not given) and birthday (''MM-DD'': day and month, never the year). A cover is a path in the '
  'public bucket `covers` or null. Never her external links (member_handles, connected only). No row when the '
  'caller may not see her (member_visible) — indistinguishable from no such member. No other accounts field, no phone.';

revoke all on function public.member_profile(uuid) from public, anon;
grant execute on function public.member_profile(uuid) to authenticated;

-- ------------------------------------------------------------- admin_member

-- As in 20270309120000_weekends_volume.sql, plus her screens.
create or replace function public.admin_member(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_result jsonb;
begin
  perform public.require_admin();
  select jsonb_build_object(
           'id', a.id, 'email', u.email, 'role', a.role, 'is_host', a.is_host, 'hidden', a.hidden,
           'joined_at', a.created_at, 'terms_accepted_at', a.terms_accepted_at,
           'invite', case when i.id is null then null
                          else jsonb_build_object('id', i.id, 'code', i.code, 'label', i.label) end,
           'name', p.name, 'avatar_path', p.avatar_path, 'updated_at', p.updated_at, 'city', p.city,
           'birth_date', p.birth_date, 'age', public.age_from(p.birth_date),
           'completed', p.completed_at is not null, 'completed_at', p.completed_at,
           'missing', coalesce(to_jsonb(public.profile_missing(a.id)), '[]'::jsonb),
           'weekend_titles', coalesce((select jsonb_agg(w.title order by w.starts_on desc, w.title)
                                         from public.profile_weekends pw
                                         join public.weekends w on w.id = pw.weekend_id
                                        where pw.profile_id = a.id), '[]'::jsonb),
           'weekends', coalesce((select jsonb_agg(jsonb_build_object(
                                          'id', w.id, 'title', w.title, 'volume', w.volume,
                                          'starts_on', w.starts_on, 'ends_on', w.ends_on,
                                          'is_active', w.is_active)
                                        order by w.starts_on desc, w.title)
                                   from public.profile_weekends pw
                                   join public.weekends w on w.id = pw.weekend_id
                                  where pw.profile_id = a.id), '[]'::jsonb),
           'genres', coalesce(to_jsonb(p.genres), '[]'::jsonb), 'genre_other', p.genre_other,
           'top_books', coalesce((select jsonb_agg(jsonb_build_object('title', b.title, 'author', b.author)
                                                   order by b.position)
                                    from public.books b where b.profile_id = a.id and b.kind = 'top'), '[]'::jsonb),
           'hate_books', coalesce((select jsonb_agg(jsonb_build_object('title', b.title, 'author', b.author)
                                                    order by b.position)
                                     from public.books b where b.profile_id = a.id and b.kind = 'hate'), '[]'::jsonb),
           'bio', p.bio,
           'sub_books', coalesce((select jsonb_agg(jsonb_build_object('title', b.title, 'author', b.author)
                                                   order by b.position)
                                    from public.books b where b.profile_id = a.id and b.kind = 'sub'), '[]'::jsonb),
           'top_screens', coalesce(to_jsonb(p.top_screens), '[]'::jsonb),
           'screens', coalesce((select jsonb_agg(jsonb_build_object('title', s.title, 'kind', s.kind, 'tmdb_id', s.tmdb_id,
                                                                    'year', s.year)
                                                  order by s.position)
                                  from public.screens s where s.profile_id = a.id), '[]'::jsonb),
           'reading_language', p.reading_language,
           'drinks', coalesce(to_jsonb(p.drinks), '[]'::jsonb), 'drink_other', p.drink_other,
           'emojis', coalesce(to_jsonb(p.emojis), '[]'::jsonb),
           'hobbies', coalesce(to_jsonb(p.hobbies), '[]'::jsonb), 'hobby_other', p.hobby_other,
           'job', p.job,
           'instagram', h.instagram, 'goodreads', h.goodreads,
           'reado', h.reado, 'storygraph', h.storygraph, 'tiktok', h.tiktok,
           'banned', a.banned_at is not null, 'banned_at', a.banned_at, 'banned_by', a.banned_by,
           'banned_by_name', public.account_label(a.banned_by), 'ban_reason', a.ban_reason,
           'reports', (select count(*)::int from public.reports r where r.reported_id = a.id),
           'open_reports', (select count(*)::int from public.reports r
                             where r.reported_id = a.id and r.resolved_at is null))
    into v_result
    from public.accounts a
    join auth.users u on u.id = a.id
    left join public.profiles p on p.id = a.id
    left join public.invite_codes i on i.id = a.invite_code_id
    left join public.profile_handles h on h.profile_id = a.id
   where a.id = p_id;

  if v_result is null then
    raise exception 'admin_member_unavailable' using errcode = 'no_data_found';
  end if;
  return v_result;
end;
$$;

comment on function public.admin_member(uuid) is
  'One member for the organizer: account (email, role, is_host, hidden, joined_at, consent, invite {id, code, '
  'label}), profile (name, photo, city, birth_date, age, weekend_titles, weekends [{id, title, starts_on, '
  'ends_on, is_active, volume}], genres, books, bio, job; "Mehr über dich": sub_books, screens (title, kind, tmdb_id, year) and top_screens, reading_language, drinks '
  '(+ drink_other), emojis, hobbies (+ hobby_other), instagram, goodreads, reado, storygraph, tiktok; completed, '
  'missing keys), ban (banned, banned_at, banned_by + name, ban_reason), reports about her (all, open). Never her '
  'chats, never her phone. Raises admin_member_unavailable, admin_only.';

-- ------------------------------------------------------------------- export

-- As in 20270310120000_chat_voice.sql, plus her screens (and the posters of top_screen_covers from them).
create or replace function public.export_my_data()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  return jsonb_build_object(
    'format', 'trappist-export-1',
    'exported_at', now(),

    'account', (
      select jsonb_build_object(
               'id', a.id,
               'email', u.email,
               'role', a.role,
               'is_host', a.is_host,
               'hidden', a.hidden,
               'in_suggestions', a.in_suggestions,
               'created_at', a.created_at,
               'terms_accepted_at', a.terms_accepted_at,
               'invite', case when i.id is null then null
                              else jsonb_build_object('code', i.code, 'label', i.label) end)
        from public.accounts a
        join auth.users u on u.id = a.id
        left join public.invite_codes i on i.id = a.invite_code_id
       where a.id = v_uid),

    'profile', (
      select jsonb_build_object(
               'name', p.name, 'job', p.job, 'birth_date', p.birth_date, 'city', p.city, 'lat', p.lat, 'lng', p.lng,
               'genres', coalesce(to_jsonb(p.genres), '[]'::jsonb), 'genre_other', p.genre_other,
               'bio', p.bio, 'avatar_path', p.avatar_path, 'wizard_step', p.wizard_step,
               'top_screens', coalesce(to_jsonb(p.top_screens), '[]'::jsonb),
               'top_screen_covers', coalesce((select to_jsonb(array_agg(s.poster order by s.position))
                                               from public.screens s where s.profile_id = v_uid), '[]'::jsonb),
               'reading_language', p.reading_language,
               'drinks', coalesce(to_jsonb(p.drinks), '[]'::jsonb), 'drink_other', p.drink_other,
               'emojis', coalesce(to_jsonb(p.emojis), '[]'::jsonb),
               'hobbies', coalesce(to_jsonb(p.hobbies), '[]'::jsonb), 'hobby_other', p.hobby_other,
               'completed_at', p.completed_at, 'created_at', p.created_at, 'updated_at', p.updated_at)
        from public.profiles p
       where p.id = v_uid),

    'books', coalesce((
      select jsonb_agg(jsonb_build_object(
               'kind', b.kind, 'position', b.position, 'title', b.title, 'author', b.author, 'cover', b.cover,
               'created_at', b.created_at, 'updated_at', b.updated_at)
             order by b.kind desc, b.position)
        from public.books b
       where b.profile_id = v_uid), '[]'::jsonb),

    'screens', coalesce((
      select jsonb_agg(jsonb_build_object(
               'position', s.position, 'title', s.title, 'kind', s.kind, 'tmdb_id', s.tmdb_id, 'year', s.year,
               'poster', s.poster, 'created_at', s.created_at, 'updated_at', s.updated_at)
             order by s.position)
        from public.screens s
       where s.profile_id = v_uid), '[]'::jsonb),

    'weekends', coalesce((
      select jsonb_agg(jsonb_build_object(
               'title', w.title, 'volume', w.volume,
               'starts_on', w.starts_on, 'ends_on', w.ends_on, 'location', w.location)
             order by w.starts_on desc, w.title)
        from public.profile_weekends pw
        join public.weekends w on w.id = pw.weekend_id
       where pw.profile_id = v_uid), '[]'::jsonb),

    'connections', coalesce((
      select jsonb_agg(jsonb_build_object(
               'member_id', o.id, 'member_name', o.name, 'state', s.state,
               'requested_by_me', c.requester_id = v_uid,
               'created_at', c.created_at, 'responded_at', c.responded_at)
             order by c.created_at desc, c.id)
        from public.connections c
        join public.profiles o on o.id = public.connection_other(c, v_uid)
        cross join lateral (
          select case when c.status = 'declined' and c.addressee_id = v_uid then 'declined'
                      else public.connection_view(c, v_uid) end as state) s
       where v_uid in (c.requester_id, c.addressee_id)
         and s.state <> 'none'), '[]'::jsonb),

    'conversations', coalesce((
      select jsonb_agg(jsonb_build_object(
               'conversation_id', v.id,
               'member_id', o.id,
               'member_name', o.name,
               'created_at', v.created_at,
               'messages', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'from_me', m.sender_id is not distinct from v_uid,
                          'kind', m.kind,
                          'body', case when m.kind = 'phone_share' and m.sender_id is distinct from v_uid
                                       then null else m.body end,
                          'media', case when m.kind = 'media' then jsonb_build_object(
                                     'kind', m.media_kind, 'path', m.media_path, 'url', m.media_url,
                                     'width', m.media_width, 'height', m.media_height,
                                     'duration_ms', m.media_duration_ms, 'peaks', m.media_peaks) end,
                          'created_at', m.created_at,
                          'read_at', m.read_at)
                        order by m.created_at, m.id)
                   from public.messages m
                  where m.conversation_id = v.id), '[]'::jsonb))
             order by v.last_message_at desc, v.id)
        from public.conversations v
        left join public.profiles o
          on o.id = case when v.member_a = v_uid then v.member_b else v.member_a end
       where v_uid in (v.member_a, v.member_b)), '[]'::jsonb),

    'reactions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'conversation_id', m.conversation_id,
               'message_created_at', m.created_at,
               'message_from_me', m.sender_id is not distinct from v_uid,
               'emoji', r.emoji,
               'created_at', r.created_at)
             order by r.created_at, r.message_id)
        from public.message_reactions r
        join public.messages m on m.id = r.message_id
       where r.account_id = v_uid), '[]'::jsonb),

    'phone', (select ph.phone from public.member_phones ph where ph.profile_id = v_uid),

    'handles', (select jsonb_build_object('instagram', h.instagram, 'goodreads', h.goodreads,
                                          'reado', h.reado, 'storygraph', h.storygraph, 'tiktok', h.tiktok,
                                          'updated_at', h.updated_at)
                  from public.profile_handles h where h.profile_id = v_uid),

    'blocks', coalesce((
      select jsonb_agg(jsonb_build_object('member_id', o.id, 'member_name', o.name, 'created_at', b.created_at)
             order by b.created_at desc, o.id)
        from public.blocks b
        join public.profiles o on o.id = b.blocked_id
       where b.blocker_id = v_uid), '[]'::jsonb),

    'notification_prefs', (
      select jsonb_build_object('requests', n.requests, 'messages', n.messages, 'accepts', n.accepts,
                                'updated_at', n.updated_at)
        from public.get_notification_prefs() n),

    'push_devices', coalesce((
      select jsonb_agg(jsonb_build_object('created_at', s.created_at, 'user_agent', s.user_agent,
                                          'last_used_at', s.last_used_at)
             order by s.created_at, s.id)
        from public.push_subscriptions s
       where s.profile_id = v_uid), '[]'::jsonb)
  );
end;
$$;

comment on function public.export_my_data() is
  'Everything the database holds about the caller as one JSON document (#21, format trappist-export-1): '
  'account (email, role, is_host, hidden, in_suggestions, consent, invite used), profile (her birth_date, job and the "Mehr über dich" fields included, top_screen_covers: the poster path of each top_screens title or null), books (top, hate, sub; with the path of each cover in covers), screens (Serien & Filme: title, TMDB kind and id, year, the path of the poster in covers), '
  'weekends (with the number she knows each by — her own export keeps the title too), connections (with the other member''s name; a request of hers that was declined reads '
  'requested), conversations with all their messages (a number another member shared is left out; a picture as its '
  'kind, its path in chat-media (a GIF from KLIPY: its address there, "url") and its size; a voice message its path, length in ms and waveform, never the audio), her reactions (the emoji and the message they are on: '
  'its conversation and time), her '
  'phone, her external links: Instagram, Goodreads, READO, StoryGraph, TikTok (handles), her blocks, notification settings, the devices she gets push notifications on (added, last '
  'confirmed, browser; never the address or keys). Never another member''s private data (no date of birth, '
  'no number), never reports. Raises not_signed_in.';

-- ------------------------------------------------------------ matching_sides

-- As in 20270311120000_matching_titles.sql, except for the Serien & Filme: `k` of a title is the TMDB entry
-- (matching_compare() compares the keys as it did the folded titles).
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
  sk as materialized (
    select s.profile_id, s.position, s.title,
           case when s.tmdb_id is not null then 'tmdb:' || s.kind || ':' || s.tmdb_id
                else coalesce((select 'tmdb:' || x.kind || ':' || x.tmdb_id
                                 from public.screens x
                                where x.tmdb_id is not null
                                  and public.matching_fold(x.title) = public.matching_fold(s.title)
                                group by x.kind, x.tmdb_id
                                order by count(*) desc, x.kind, x.tmdb_id
                                limit 1),
                              public.matching_fold(s.title)) end as k
      from public.screens s)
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
         p.reading_language
    from public.profiles p
    join public.accounts a on a.id = p.id
   where p.completed_at is not null
     and a.banned_at is null
     and not a.hidden;
$$;
