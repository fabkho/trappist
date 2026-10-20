-- A DDL that cannot get its lock fails fast instead of queueing members behind it (audit 2026-10-14, #7).
set lock_timeout = '3s';

-- Der zweite Ort im Profil (Testrunde 10, Auftrag `r10-second-location`).
--
-- Ein Mitglied lebt in zwei Städten (Wohnort + Zweitwohnsitz, "zweite Heimat") und konnte bisher nur eine
-- angeben; die anderen sahen nicht, dass sie eigentlich am selben Ort ist. Der zweite Ort ist freiwillig,
-- wird wie der erste gesucht, gespeichert und gejittert, steht im Profil, auf der Karte (ein zweiter Pin,
-- derselbe Stil) und zählt im Matching: Abstand und "gleiche Stadt" gelten über beide Orte, genommen wird
-- das nächste der bis zu vier Paare.
--
--  1. profiles.city2 / lat2 / lng2 — dieselben Regeln wie city/lat/lng: getrimmt, blank ist abwesend,
--     1–80 Zeichen, die drei kommen und gehen zusammen (profiles_location2_complete), außerhalb
--     Deutschlands wird nicht gespeichert (location_outside_germany), und jitter_point() setzt den Punkt
--     wie beim ersten Ort auf einen zufälligen Punkt im Umkreis von ~2 km (auf sechs Nachkommastellen,
--     damit ein zurückgeschriebener Punkt derselbe bleibt). Ohne ersten Ort gibt es keinen zweiten, und
--     zwei gleiche Orte sind einer (profiles_prepare räumt beides auf, verglichen mit matching_fold, also
--     ohne Akzente und Schreibweise; der Client fragt es vorher ab).
--  2. der Matching-Cache (20270402120000_matching_cache.sql): die drei Spalten sind Eingaben des Matchings
--     wie city/lat/lng, also weckt sie der Trigger auf profiles mit (WHEN in
--     matching_cache_profiles_update), und die Fassung in matching_cache_state steigt, damit der nächste
--     Aufruf neu baut — sonst hielte der Cache einen Stand ohne den zweiten Ort.
--  3. profiles_prepare() (20270308120000_profile_job_birthday_links.sql) trägt den zweiten Ort mit:
--     getrimmt, gejittert, und weg, wenn es keinen ersten gibt oder beide derselbe Ort sind.
--  4. map_members() (20261215130000_birth_date.sql) trägt city2/lat2/lng2 (die Karte zeichnet daraus zwei
--     Pins), member_profile() (20270405120000_weekend_title.sql) city2 (das Profilblatt zeigt
--     "Hannover · Greifswald").
--  5. das Matching: matching_sides() (20270402120000_matching_cache.sql, mit dem set-basierten Screens-Teil)
--     trägt city2/lat2/lng2 am Ende des side, matching_compare() (20270405120000_weekend_title.sql, mit den
--     Wochenend-Namen) nimmt den nächsten der bis zu vier Abstände (matching_km, eine reine Funktion) und
--     lässt die Stadt-Gemeinsamkeit über beide Orte gelten; die Stadt in der Begründung ist ihre
--     Schreibweise (ihr erster Ort, wenn er passt).
--  6. export_my_data() (20270420120000_feed_book_posts.sql: Umfragen aus 20270331120000, die
--     Wochenend-Namen aus 20270405120000 und die Buch-Posts aus #283) trägt den zweiten Ort mit
--     (Auskunft, Art. 15 DSGVO).
--
-- Jede der neu gebauten Funktionen ist von ihrer Fassung auf main übernommen und nur um den zweiten Ort
-- erweitert (#268/#271/#276 liegen darunter).
--
-- Die Spalten stehen in derselben Zeile wie der erste Ort, also gelten dieselben RLS-Policies und
-- dieselben Spaltenrechte (select/update, nur die eigenen Felder); gelesen werden sie über dieselben
-- Wege wie bisher (map_members, member_profile).

-- --------------------------------------------------------------- 1. die Spalten

alter table public.profiles
  add column city2 text,
  add column lat2  double precision,
  add column lng2  double precision;

alter table public.profiles
  add constraint profiles_city2_len
    check (city2 is null or char_length(city2) between 1 and 80),
  -- Ein zweiter Ort ohne Koordinaten (oder umgekehrt) ist kein Ort auf der Karte:
  -- die drei kommen und gehen zusammen, wie beim ersten Ort.
  add constraint profiles_location2_complete
    check ((city2 is null) = (lat2 is null) and (lat2 is null) = (lng2 is null));

comment on column public.profiles.city2 is
  'Zweiter Ort (Zweitwohnsitz, zweite Heimat), freiwillig: derselbe Anzeigename wie city. Null: kein zweiter Ort.';
comment on column public.profiles.lat2 is
  'Wie lat: der Client schickt den Mittelpunkt, profiles_prepare speichert einen zufälligen Punkt im Umkreis von ~2 km.';
comment on column public.profiles.lng2 is
  'Zusammen mit lat2 gejittert; der genaue Mittelpunkt des zweiten Orts wird nie gespeichert.';

grant select (city2, lat2, lng2) on public.profiles to authenticated;
grant update (city2, lat2, lng2) on public.profiles to authenticated;

-- ------------------------------------------------------ 2. der Matching-Cache

-- Derselbe Trigger wie in 20270402120000_matching_cache.sql, mit den drei neuen Spalten im WHEN: city2/lat2/lng2
-- sind Eingaben eines side (Abstand, "gleiche Stadt"), eine Änderung an ihnen muss die Fassung also heben.
-- Alles andere bleibt: der statement-Trigger deckt INSERT und DELETE ab, und eine Spalte, die matching nicht
-- liest (bio, job, …), weckt ihn weiterhin nicht.
drop trigger matching_cache_profiles_update on public.profiles;

create trigger matching_cache_profiles_update after update on public.profiles
  for each row when ((old.completed_at, old.city, old.lat, old.lng, old.city2, old.lat2, old.lng2,
                      old.genres, old.genre_other, old.hobbies, old.hobby_other, old.drinks, old.drink_other,
                      old.emojis, old.reading_language)
                     is distinct from
                     (new.completed_at, new.city, new.lat, new.lng, new.city2, new.lat2, new.lng2,
                      new.genres, new.genre_other, new.hobbies, new.hobby_other, new.drinks, new.drink_other,
                      new.emojis, new.reading_language))
  execute function public.matching_cache_touch();

-- Was ein side ist, hat sich geändert (der Typ matching_side trägt drei Attribute mehr), also steigt die
-- Fassung: der nächste Aufruf von member_suggestions() oder shared_with() baut den Cache neu
-- (matching_cache_fresh(), die Regel steht am Kopf von 20270402120000_matching_cache.sql). Der Neuaufbau
-- bleibt der faule, wie dort entworfen.
update public.matching_cache_state set version = version + 1 where singleton;

-- -------------------------------------------------------- 3. der Schreibweg

-- As in 20270308120000_profile_job_birthday_links.sql, plus the second place (city2/lat2/lng2,
-- the same rules as the first one: trimmed, jittered, dropped without a first place or as a duplicate).
create or replace function public.profiles_prepare()
returns trigger
language plpgsql
-- Definer only so it may call jitter_point(), which is not the API's to call.
security definer
set search_path = public, pg_catalog
as $$
declare
  steps constant text[] := array['about', 'photo', 'weekends-genre', 'top', 'hate', 'bio', 'more'];
  moved record;
begin
  new.name        := nullif(btrim(new.name), '');
  new.city        := nullif(btrim(new.city), '');
  new.city2       := nullif(btrim(new.city2), '');
  new.genre_other := nullif(btrim(new.genre_other), '');
  new.bio         := nullif(btrim(new.bio), '');
  new.job         := nullif(btrim(new.job), '');
  new.drink_other := nullif(btrim(new.drink_other), '');
  new.hobby_other := nullif(btrim(new.hobby_other), '');
  new.top_screens := public.clean_text_list(new.top_screens);
  new.emojis      := public.clean_text_list(new.emojis);
  new.drinks      := nullif(new.drinks, '{}');
  new.hobbies     := nullif(new.hobbies, '{}');

  if new.job is not null and char_length(new.job) > 60 then
    raise exception 'job_too_long' using errcode = 'check_violation';
  end if;

  if not coalesce('andere' = any(new.genres), false) then
    new.genre_other := null;
  end if;
  if not coalesce('andere' = any(new.drinks), false) then
    new.drink_other := null;
  end if;
  if not coalesce('andere' = any(new.hobbies), false) then
    new.hobby_other := null;
  end if;

  if new.birth_date is not null
     and (tg_op = 'INSERT' or new.birth_date is distinct from old.birth_date)
     and (new.birth_date > (now() at time zone 'Europe/Berlin')::date
          or public.age_from(new.birth_date) not between 18 and 99) then
    raise exception 'birth_date_out_of_range' using errcode = 'check_violation';
  end if;

  if new.lat is not null and new.lng is not null
     and (tg_op = 'INSERT' or new.lat is distinct from old.lat or new.lng is distinct from old.lng) then
    if new.lat not between 47.0 and 55.3 or new.lng not between 5.5 and 15.5 then
      raise exception 'location_outside_germany' using errcode = 'check_violation';
    end if;
    moved := public.jitter_point(new.lat, new.lng);
    new.lat := round(moved.lat::numeric, 6)::double precision;
    new.lng := round(moved.lng::numeric, 6)::double precision;
  end if;

  -- Der zweite Ort: er braucht einen ersten, und zwei gleiche Orte sind einer.
  -- Der Client fragt beides vorher ab; das hier ist der Rückhalt für alles, was
  -- die Zeile auf einem anderen Weg schreibt. Verglichen wird mit matching_fold,
  -- wie die Stadt-Gemeinsamkeit im Matching: Schreibweise, Akzente und Umlaute
  -- ("Zürich" ist "Zurich") zählen nicht. Der Client faltet genauso
  -- (web/app/utils/places.ts, samePlace: NFKD, Akzente weg, klein), ist aber
  -- enger (keine Artikel, keine Satzzeichen) — hier gilt dieselbe Regel wie
  -- beim Matching: was dort eine Stadt ist, wird nicht zweimal gespeichert.
  if new.city2 is not null
     and (new.city is null
          or public.matching_fold(new.city) = public.matching_fold(new.city2)) then
    new.city2 := null;
    new.lat2  := null;
    new.lng2  := null;
  end if;

  -- Der zweite Pin, genau wie der erste: ein zurückgeschriebener (schon
  -- gejitterter) Punkt ist ein No-op, alles andere wird frisch gejittert.
  if new.lat2 is not null and new.lng2 is not null
     and (tg_op = 'INSERT' or new.lat2 is distinct from old.lat2 or new.lng2 is distinct from old.lng2) then
    if new.lat2 not between 47.0 and 55.3 or new.lng2 not between 5.5 and 15.5 then
      raise exception 'location_outside_germany' using errcode = 'check_violation';
    end if;
    moved := public.jitter_point(new.lat2, new.lng2);
    new.lat2 := round(moved.lat::numeric, 6)::double precision;
    new.lng2 := round(moved.lng::numeric, 6)::double precision;
  end if;

  if tg_op = 'UPDATE' and old.wizard_step is not null
     and (new.wizard_step is null
          or array_position(steps, new.wizard_step) < array_position(steps, old.wizard_step)) then
    new.wizard_step := old.wizard_step;
  end if;

  return new;
end;
$$;

-- ------------------------------------------------------- 4. Karte und Blatt

-- As in 20261215130000_birth_date.sql, plus city2/lat2/lng2: the map draws her second pin in the
-- same style. Dropped and created anew (the result type grows), so the comment and the grants
-- come with it.

drop function public.map_members();

create function public.map_members()
returns table (
  id          uuid,
  name        text,
  age         integer,
  city        text,
  lat         double precision,
  lng         double precision,
  city2       text,
  lat2        double precision,
  lng2        double precision,
  avatar_path text,
  updated_at  timestamptz,
  weekend_ids uuid[],
  is_me       boolean,
  is_host     boolean
)
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select p.id, p.name, public.age_from(p.birth_date), p.city, p.lat, p.lng,
         p.city2, p.lat2, p.lng2,
         p.avatar_path, p.updated_at,
         coalesce((select array_agg(pw.weekend_id order by pw.weekend_id)
                     from public.profile_weekends pw
                    where pw.profile_id = p.id), '{}'::uuid[]),
         p.id = auth.uid(),
         coalesce((select a.is_host from public.accounts a where a.id = p.id), false)
    from public.profiles p
   where public.member_visible(p.id)
   order by p.name, p.id;
$$;

comment on function public.map_members() is
  'Every member the caller may see (member_visible), herself included as is_me: id, name, age (never the '
  'date), city, the jittered lat/lng, city2/lat2/lng2 (her second place, null without one), avatar_path '
  '(+ updated_at as its version), weekend_ids, is_host (the '
  'Gastgeberin). Empty while her own profile is not complete. No other accounts field.';

revoke all on function public.map_members() from public, anon;
grant execute on function public.map_members() to authenticated;

-- As in 20270405120000_weekend_title.sql, plus city2 (the second city; the points stay out of the sheet,
-- the map has map_members()). Dropped and created anew, so the comment and the grants come with it.

drop function public.member_profile(uuid);

create function public.member_profile(p_id uuid)
returns table (
  id             uuid,
  name           text,
  age            integer,
  city           text,
  city2          text,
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
  screens        jsonb,
  reading_formats text[],
  pets           text[],
  sub_range      text,
  sub_count      integer,
  autobuy_authors jsonb,
  weekends        jsonb
)
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select p.id, p.name, public.age_from(p.birth_date), p.city, p.city2, p.avatar_path, p.updated_at,
         coalesce((select array_agg(w.volume order by w.volume) filter (where w.volume is not null)
                     from public.profile_weekends pw
                     join public.weekends w on w.id = pw.weekend_id
                    where pw.profile_id = p.id), '{}'::integer[]),
         coalesce(p.genres, '{}'::text[]),
         p.genre_other,
         coalesce((select jsonb_agg(jsonb_build_object('title', b.title, 'author', b.author, 'cover', b.cover, 'isbn', b.isbn, 'blurb', b.blurb) order by b.position)
                     from public.books b
                    where b.profile_id = p.id and b.kind = 'top'), '[]'::jsonb),
         coalesce((select jsonb_agg(jsonb_build_object('title', b.title, 'author', b.author, 'cover', b.cover, 'isbn', b.isbn, 'blurb', b.blurb) order by b.position)
                     from public.books b
                    where b.profile_id = p.id and b.kind = 'hate'), '[]'::jsonb),
         p.bio,
         coalesce((select a.is_host from public.accounts a where a.id = p.id), false),
         coalesce((select jsonb_agg(jsonb_build_object('title', b.title, 'author', b.author, 'cover', b.cover, 'isbn', b.isbn, 'blurb', b.blurb) order by b.position)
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
                     from public.screens s where s.profile_id = p.id), '[]'::jsonb),
         coalesce(p.reading_formats, '{}'::text[]),
         coalesce(p.pets, '{}'::text[]),
         p.sub_range,
         p.sub_count,
         coalesce((select jsonb_agg(jsonb_build_object('name', x.name, 'ol_key', x.ol_key, 'top_work', x.top_work)
                                    order by x.position)
                     from public.autobuy_authors x where x.profile_id = p.id), '[]'::jsonb),
         coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'title', w.title, 'volume', w.volume,
                                                       'starts_on', w.starts_on)
                                    order by w.volume nulls last, public.weekend_name(w.title, w.volume))
                     from public.profile_weekends pw
                     join public.weekends w on w.id = pw.weekend_id
                    where pw.profile_id = p.id), '[]'::jsonb)
    from public.profiles p
   where p.id = p_id
     and (p.id = auth.uid() or public.member_visible(p.id));
$$;

comment on function public.member_profile(uuid) is
  'What the profile sheet shows of one member: name, age (never the date), city, city2 (her second place, null without one; the sheet shows "Hannover · Greifswald"), avatar_path (+ updated_at), '
  'the volumes she was at (their numbers, ascending, the weekends with a title of their own left out), genres (+ '
  'genre_other), top and hate books [{title, author, cover, isbn, blurb}] in order, bio, is_host (the '
  'Gastgeberin), and "Mehr über dich": sub_books [{title, author, cover, isbn, blurb}], screens [{title, kind, tmdb_id, year, poster}] '
  'in order (+ top_screen_covers), reading_language, drinks (+ drink_other), emojis, hobbies (+ hobby_other), '
  'reading_formats, pets, sub_range, sub_count, autobuy_authors [{name, ol_key, top_work}] in order, job, '
  'birthday (MM-DD, never the year) and weekends ([{id, title, volume, starts_on}] — how each one reads: '
  'its title if it has one, else „Volume N“, the app''s public.weekend_name rule). No row when the caller '
  'may not see her (member_visible) — indistinguishable from no such member. Never an accounts field, no phone.';

revoke all on function public.member_profile(uuid) from public, anon;
grant execute on function public.member_profile(uuid) to authenticated;

-- ------------------------------------------------------------------ 5. Matching

-- Wie in 20270318120000_profile_fields_autobuy_authors.sql, plus der zweite Ort: drei Attribute
-- hinten am Typ (die Reihenfolge der Attribute ist die Reihenfolge der Spalten im select unten),
-- matching_sides() (neu gebaut auf 20270402120000) trägt sie mit, matching_compare() (neu gebaut
-- auf 20270405120000) nimmt den nächsten der bis zu vier Abstände.
alter type public.matching_side add attribute city2 text;
alter type public.matching_side add attribute lat2 double precision;
alter type public.matching_side add attribute lng2 double precision;

-- Der Abstand zweier Punkte in Kilometern (Haversine, wie in matching_compare bisher): eine reine
-- Funktion, damit die vier Paare lesbar bleiben. Null, wenn ein Punkt fehlt (least() übergeht Null).
create or replace function public.matching_km(
  p_lat1 double precision, p_lng1 double precision, p_lat2 double precision, p_lng2 double precision)
returns double precision
language sql
immutable
parallel safe
set search_path = public, pg_catalog
as $$
  select 2 * 6371 * asin(sqrt(
           power(sin(radians(p_lat2 - p_lat1) / 2), 2)
           + cos(radians(p_lat1)) * cos(radians(p_lat2)) * power(sin(radians(p_lng2 - p_lng1) / 2), 2)));
$$;

comment on function public.matching_km(double precision, double precision, double precision, double precision) is
  'Die Entfernung zweier Punkte in Kilometern (Haversine). Null, wenn ein Punkt fehlt. Nur für Matching.';

revoke all on function public.matching_km(double precision, double precision, double precision, double precision)
  from public, anon, authenticated;

-- As in 20270402120000_matching_cache.sql, plus the second place (city2/lat2/lng2 at the end of the side, the
-- order of the type's attributes): a side carries both places, and matching_compare() takes the nearest distance.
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
                     from ab b where b.profile_id = p.id), '[]'),
         p.city2, p.lat2, p.lng2
    from public.profiles p
    join public.accounts a on a.id = p.id
   where p.completed_at is not null
     and a.banned_at is null
     and not a.hidden;
$$;

revoke all on function public.matching_sides() from public, anon, authenticated;

create or replace function public.matching_compare(
  me public.matching_side, o public.matching_side, p_df jsonb, p_n integer)
returns table (score double precision, reasons jsonb)
language plpgsql
immutable
set search_path = public, pg_catalog
as $$
declare
  v_sum_ws double precision := 0;
  v_sum_w  double precision := 0;
  v_said   jsonb := '[]';   -- [{s: strength, r: reason}] in the order said
  v_spark  jsonb;
  v_e      double precision := 0;
  v_shared text[];
  v_names  text[];
  v_volumes integer[];
  v_city   text;
  v_n      integer;
  v_s      double precision;
  v_km     double precision;
  v_keys   text[];
  v_f      double precision := 1;
  v_ab_names text[] := '{}';   -- name keys of the auto-buy authors they share (the book-author reason leaves them out)
  v_ab_f   double precision;
  v_ab_e   double precision := 0;
  r        record;
begin
  v_ab_names := array(select distinct x ->> 'a' from jsonb_array_elements(coalesce(me.autobuy, '[]')) x
                       where exists (select 1 from jsonb_array_elements(coalesce(o.autobuy, '[]')) y where y ->> 'k' = x ->> 'k'));

  -- Lieblingsbücher (three to ten are required, so both always have some). The
  -- more books a pair may name, the likelier they share one by chance: the
  -- evidence of a shared book is scaled by sqrt(3 / the shorter list), so
  -- lists of up to three score as ever and two lists of ten count 0.55 per book.
  if jsonb_array_length(me.top) > 0 and jsonb_array_length(o.top) > 0 then
    v_f := sqrt(3.0 / greatest(3, least(jsonb_array_length(me.top), jsonb_array_length(o.top))));
    v_shared := array(select distinct x ->> 'k' from jsonb_array_elements(me.top) x
                       where x ->> 'k' <> ''
                         and exists (select 1 from jsonb_array_elements(o.top) y where y ->> 'k' = x ->> 'k'));
    for r in
      select * from (
      select distinct on (x ->> 'k') x ->> 'title' as title,
             coalesce(x ->> 'author', (select y ->> 'author' from jsonb_array_elements(o.top) y
                                        where y ->> 'k' = x ->> 'k' and y ->> 'author' is not null limit 1)) as author,
             public.matching_rarity(p_df, p_n, 'b:' || (x ->> 'k')) as rarity, i
        from jsonb_array_elements(me.top) with ordinality m(x, i)
       where x ->> 'k' = any(v_shared)
       order by x ->> 'k', i) d order by d.i
    loop
      v_e := v_e + v_f * (0.6 + 0.4 * r.rarity);
      v_said := v_said || jsonb_build_object('s', 2.3 + 0.2 * r.rarity,
                  'r', jsonb_build_object('kind', 'book', 'title', r.title, 'author', r.author));
    end loop;

    -- The same author with other books: the bridge across languages. Not for
    -- an author whose book they already share.
    for r in
      select distinct on (x ->> 'a') x ->> 'author' as name
        from jsonb_array_elements(me.top) with ordinality m(x, i)
       where x ->> 'a' is not null
         and x ->> 'a' <> all(v_ab_names)
         and x ->> 'k' <> all(v_shared)
         and exists (select 1 from jsonb_array_elements(o.top) y
                      where y ->> 'a' = x ->> 'a' and y ->> 'k' <> all(v_shared))
         and not exists (select 1 from jsonb_array_elements(me.top || o.top) z
                          where z ->> 'a' = x ->> 'a' and z ->> 'k' = any(v_shared))
       order by x ->> 'a', i
    loop
      v_e := v_e + v_f * 0.35;
      v_said := v_said || jsonb_build_object('s', 0.85, 'r', jsonb_build_object('kind', 'author', 'name', r.name));
    end loop;

    -- Her favourite lies on my SuB (loves: her), mine on hers (loves: you).
    for r in
      select z ->> 'title' as title, 'her' as loves, i
        from jsonb_array_elements(o.top) with ordinality t(y, i)
        join lateral (select z from jsonb_array_elements(me.sub) z where z ->> 'k' = y ->> 'k' limit 1) s on true
       where y ->> 'k' <> ''
      union all
      select x ->> 'title', 'you', 10 + i from jsonb_array_elements(me.top) with ordinality t(x, i)
       where x ->> 'k' <> '' and exists (select 1 from jsonb_array_elements(o.sub) z where z ->> 'k' = x ->> 'k')
      order by 3
    loop
      v_e := v_e + v_f * 0.25;
      v_said := v_said || jsonb_build_object('s', 0.5,
                  'r', jsonb_build_object('kind', 'sub_love', 'title', r.title, 'loves', r.loves));
    end loop;

    v_sum_ws := v_sum_ws + 5 * (1 - exp(-1.4 * v_e));
    v_sum_w := v_sum_w + 5;

    -- Gesprächsstoff: one loves what the other could not stand. No points.
    select jsonb_build_object('kind', 'spark', 'title', t.title, 'loves', t.loves) into v_spark
      from (
        select z ->> 'title' as title, 'her' as loves, i
          from jsonb_array_elements(o.top) with ordinality t(y, i)
          join lateral (select z from jsonb_array_elements(me.hate) z where z ->> 'k' = y ->> 'k' limit 1) s on true
         where y ->> 'k' <> ''
        union all
        select x ->> 'title', 'you', 10 + i from jsonb_array_elements(me.top) with ordinality t(x, i)
         where x ->> 'k' <> '' and exists (select 1 from jsonb_array_elements(o.hate) z where z ->> 'k' = x ->> 'k')
      ) t
     order by t.i
     limit 1;
  end if;

  -- Weekends: none 0, one 0.8, two or more 1.
  if jsonb_array_length(me.weekends) > 0 and jsonb_array_length(o.weekends) > 0 then
    select coalesce(array_agg((x ->> 'volume')::integer order by (x ->> 'volume')::integer)
                      filter (where x ->> 'volume' is not null), '{}'),
           array_agg(public.weekend_name(x ->> 'title', (x ->> 'volume')::integer)
                     order by (x ->> 'volume')::integer nulls last, x ->> 'title'),
           count(*)
      into v_volumes, v_names, v_n
      from jsonb_array_elements(me.weekends) with ordinality m(x, i)
     where exists (select 1 from jsonb_array_elements(o.weekends) y where y ->> 'id' = x ->> 'id');
    v_sum_ws := v_sum_ws + 3 * case when v_n = 0 then 0 when v_n = 1 then 0.8 else 1 end;
    v_sum_w := v_sum_w + 3;
    if v_n > 0 then
      v_said := v_said || jsonb_build_object('s', least(2.2, 1.6 + 0.3 * v_n),
                  'r', jsonb_build_object('kind', 'weekend', 'volumes', to_jsonb(v_volumes),
                                          'names', to_jsonb(v_names)));
    end if;
  end if;

  -- Genres (required): rarity-weighted Dice.
  if cardinality(me.genres) > 0 and cardinality(o.genres) > 0 then
    v_sum_ws := v_sum_ws + 3 * public.matching_dice(me.genres, o.genres, 'g:', p_df, p_n);
    v_sum_w := v_sum_w + 3;
    v_keys := array(select g from unnest(me.genres) with ordinality u(g, i) where g = any(o.genres) order by i);
    if cardinality(v_keys) > 0 then
      v_said := v_said || jsonb_build_object(
        's', 0.4 + 0.4 * (select max(public.matching_rarity(p_df, p_n, 'g:' || g)) from unnest(v_keys) g),
        'r', jsonb_build_object('kind', 'genre',
               'keys', to_jsonb(array(select case when g like 'andere:%' then 'andere' else g end from unnest(v_keys) g)),
               'other', case when exists (select 1 from unnest(v_keys) g where g like 'andere:%') then me.genre_other end));
    end if;
  end if;

  -- Nicht meins, SuB-Leichen, Serien & Filme: shared titles, saturated.
  if jsonb_array_length(me.hate) > 0 and jsonb_array_length(o.hate) > 0 then
    v_n := 0;
    for r in
      select * from (
        select distinct on (x ->> 'k') x ->> 'title' as title, i from jsonb_array_elements(me.hate) with ordinality m(x, i)
         where x ->> 'k' <> '' and exists (select 1 from jsonb_array_elements(o.hate) y where y ->> 'k' = x ->> 'k')
         order by x ->> 'k', i) d order by d.i
    loop
      v_n := v_n + 1;
      v_said := v_said || jsonb_build_object('s', 1.1, 'r', jsonb_build_object('kind', 'dislike', 'title', r.title));
    end loop;
    v_sum_ws := v_sum_ws + 2 * (1 - exp(-1.6 * v_n * sqrt(3.0 / greatest(3, least(jsonb_array_length(me.hate), jsonb_array_length(o.hate))))));
    v_sum_w := v_sum_w + 2;
  end if;

  if jsonb_array_length(me.sub) > 0 and jsonb_array_length(o.sub) > 0 then
    v_n := 0;
    for r in
      select * from (
        select distinct on (x ->> 'k') x ->> 'title' as title, i from jsonb_array_elements(me.sub) with ordinality m(x, i)
         where x ->> 'k' <> '' and exists (select 1 from jsonb_array_elements(o.sub) y where y ->> 'k' = x ->> 'k')
         order by x ->> 'k', i) d order by d.i
    loop
      v_n := v_n + 1;
      v_said := v_said || jsonb_build_object('s', 0.9, 'r', jsonb_build_object('kind', 'sub', 'title', r.title));
    end loop;
    v_sum_ws := v_sum_ws + 1.5 * (1 - exp(-1.6 * v_n * sqrt(3.0 / greatest(3, least(jsonb_array_length(me.sub), jsonb_array_length(o.sub))))));
    v_sum_w := v_sum_w + 1.5;
  end if;

  if jsonb_array_length(me.screens) > 0 and jsonb_array_length(o.screens) > 0 then
    v_n := 0;
    for r in
      select * from (
        select distinct on (x ->> 'k') x ->> 'title' as title, i from jsonb_array_elements(me.screens) with ordinality m(x, i)
         where x ->> 'k' <> '' and exists (select 1 from jsonb_array_elements(o.screens) y where y ->> 'k' = x ->> 'k')
         order by x ->> 'k', i) d order by d.i
    loop
      v_n := v_n + 1;
      v_said := v_said || jsonb_build_object('s', 0.5, 'r', jsonb_build_object('kind', 'screen', 'title', r.title));
    end loop;
    v_sum_ws := v_sum_ws + 1.5 * (1 - exp(-1.4 * v_n));
    v_sum_w := v_sum_w + 1.5;
  end if;

  -- Auto-Buy-Autor:innen: shared authors, rarity-weighted, scaled like the long book lists
  -- (an empty list is unknown in matching, never different). Counts only when both have a list.
  if jsonb_array_length(coalesce(me.autobuy, '[]')) > 0 and jsonb_array_length(coalesce(o.autobuy, '[]')) > 0 then
    v_ab_f := sqrt(3.0 / greatest(3, least(jsonb_array_length(me.autobuy), jsonb_array_length(o.autobuy))));
    for r in
      select * from (
        select distinct on (x ->> 'k')
               -- Her spelling, unless the other has the better one: the entry picked from the search first (the
               -- name Open Library has), then one without a comma („Yarros, Rebecca“), then hers.
               (select c.n from (select x ->> 'name' as n, coalesce((x ->> 'ol')::boolean, false) as ol, 0 as side
                                 union all
                                 select y ->> 'name', coalesce((y ->> 'ol')::boolean, false), 1
                                   from jsonb_array_elements(o.autobuy) y where y ->> 'k' = x ->> 'k') c
                 order by c.ol desc, c.n like '%,%', c.side limit 1) as name,
               public.matching_rarity(p_df, p_n, 'a:' || (x ->> 'k')) as rarity, i
          from jsonb_array_elements(me.autobuy) with ordinality m(x, i)
         where exists (select 1 from jsonb_array_elements(o.autobuy) y where y ->> 'k' = x ->> 'k')
         order by x ->> 'k', i) d order by d.i
    loop
      v_ab_e := v_ab_e + v_ab_f * (0.6 + 0.4 * r.rarity);
      v_said := v_said || jsonb_build_object('s', 1.9 + 0.2 * r.rarity,
                  'r', jsonb_build_object('kind', 'autobuy', 'name', r.name));
    end loop;
    v_sum_ws := v_sum_ws + 2.5 * (1 - exp(-1.4 * v_ab_e));
    v_sum_w := v_sum_w + 2.5;
  end if;

  -- Hobbys: rarity-weighted Dice.
  if cardinality(me.hobbies) > 0 and cardinality(o.hobbies) > 0 then
    v_sum_ws := v_sum_ws + 1.25 * public.matching_dice(me.hobbies, o.hobbies, 'h:', p_df, p_n);
    v_sum_w := v_sum_w + 1.25;
    v_keys := array(select h from unnest(me.hobbies) with ordinality u(h, i) where h = any(o.hobbies) order by i);
    if cardinality(v_keys) > 0 then
      v_said := v_said || jsonb_build_object('s', 0.35,
        'r', jsonb_build_object('kind', 'hobby',
               'keys', to_jsonb(array(select case when h like 'andere:%' then 'andere' else h end from unnest(v_keys) h)),
               'other', case when exists (select 1 from unnest(v_keys) h where h like 'andere:%') then me.hobby_other end));
    end if;
  end if;

  -- Lesesprache: same 1, one of them mixed 0.5. A reason only for en / mixed.
  if me.language is not null and o.language is not null then
    v_s := case when me.language = o.language then 1 when 'mixed' in (me.language, o.language) then 0.5 else 0 end;
    v_sum_ws := v_sum_ws + v_s;
    v_sum_w := v_sum_w + 1;
    if me.language = o.language and me.language <> 'de' then
      v_said := v_said || jsonb_build_object('s', 0.25,
                  'r', jsonb_build_object('kind', 'language', 'language', me.language));
    end if;
  end if;

  -- Drinks and emojis: small, plain Dice.
  if cardinality(me.drinks) > 0 and cardinality(o.drinks) > 0 then
    v_sum_ws := v_sum_ws + 0.5 * public.matching_dice(me.drinks, o.drinks, null, p_df, p_n);
    v_sum_w := v_sum_w + 0.5;
    v_keys := array(select d from unnest(me.drinks) with ordinality u(d, i) where d = any(o.drinks) order by i);
    if cardinality(v_keys) > 0 then
      v_said := v_said || jsonb_build_object('s', 0.2,
        'r', jsonb_build_object('kind', 'drink',
               'keys', to_jsonb(array(select case when d like 'andere:%' then 'andere' else d end from unnest(v_keys) d)),
               'other', case when exists (select 1 from unnest(v_keys) d where d like 'andere:%') then me.drink_other end));
    end if;
  end if;

  if cardinality(me.emojis) > 0 and cardinality(o.emojis) > 0 then
    v_sum_ws := v_sum_ws + 0.5 * public.matching_dice(me.emojis, o.emojis, null, p_df, p_n);
    v_sum_w := v_sum_w + 0.5;
    v_keys := array(select e from unnest(me.emojis) with ordinality u(e, i) where e = any(o.emojis) order by i);
    if cardinality(v_keys) > 0 then
      v_said := v_said || jsonb_build_object('s', 0.15, 'r', jsonb_build_object('kind', 'emoji', 'emojis', to_jsonb(v_keys)));
    end if;
  end if;

  -- Distance (the city is required): e^(−km/150) over the NEAREST of the up-to-four pairs — either side may
  -- have a second place, and a member who lives in two cities is as near as her nearer place. Same city, or
  -- under 60 km in steps of 5 km (the pins are jittered ~2 km; never finer than that).
  if me.lat is not null and o.lat is not null then
    v_km := least(
      public.matching_km(me.lat, me.lng, o.lat, o.lng),
      public.matching_km(me.lat, me.lng, o.lat2, o.lng2),
      public.matching_km(me.lat2, me.lng2, o.lat, o.lng),
      public.matching_km(me.lat2, me.lng2, o.lat2, o.lng2));
    v_sum_ws := v_sum_ws + 1.5 * exp(-v_km / 150);
    v_sum_w := v_sum_w + 1.5;
    -- The same city over both places; the reason names her spelling — her first place when it is the shared
    -- one, else her second.
    v_city := (select x
                 from unnest(array[me.city, me.city2]) x
                where public.matching_fold(x) <> ''
                  and public.matching_fold(x) = any (array[public.matching_fold(o.city),
                                                          public.matching_fold(o.city2)])
                order by x is distinct from me.city
                limit 1);
    if v_city is not null then
      v_said := v_said || jsonb_build_object('s', 0.9, 'r', jsonb_build_object('kind', 'city', 'city', v_city));
    elsif v_km < 60 then
      v_said := v_said || jsonb_build_object('s', 0.6,
                  'r', jsonb_build_object('kind', 'near', 'km', greatest(5, (round(v_km / 5) * 5)::integer)));
    end if;
  end if;

  score := (v_sum_ws + 4 * 0.18) / (v_sum_w + 4);
  -- At most two reasons of a kind (ten shared books would be four lines of „Ihr
  -- liebt beide …“ and push the weekends and the genres out).
  reasons := coalesce((select jsonb_agg(x -> 'r' order by (x ->> 's')::double precision desc, i)
                         from (select x, i
                                 from (select x, i, row_number() over (partition by x -> 'r' ->> 'kind'
                                                                       order by (x ->> 's')::double precision desc, i) as n
                                         from jsonb_array_elements(v_said) with ordinality t(x, i)) c
                                where n <= 2
                                order by (x ->> 's')::double precision desc, i limit 4) best), '[]')
             || case when v_spark is null then '[]'::jsonb else jsonb_build_array(v_spark) end;
  return next;
end;
$$;

comment on function public.matching_compare(matching_side, matching_side, jsonb, integer) is
  'The score of one pair and the reasons behind it, in the order they are said. A weekend reason is '
  '{kind: "weekend", volumes: [3], names: ["Volume 3"]} — the numbers as before, a weekend with a title '
  'of its own left out of them (it has no number), and how each one reads beside them '
  '(public.weekend_name: Volumes first by number, the titled ones after them). A city reason names her '
  'spelling — her first place when it is the shared one, else her second — and the distance is the nearest '
  'of the up-to-four pairs of their places (matching_km).';

-- ------------------------------------------------------------------- 6. Auskunft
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
               'city2', p.city2, 'lat2', p.lat2, 'lng2', p.lng2,
               'genres', coalesce(to_jsonb(p.genres), '[]'::jsonb), 'genre_other', p.genre_other,
               'bio', p.bio, 'avatar_path', p.avatar_path, 'wizard_step', p.wizard_step,
               'top_screens', coalesce(to_jsonb(p.top_screens), '[]'::jsonb),
               'top_screen_covers', coalesce((select to_jsonb(array_agg(s.poster order by s.position))
                                               from public.screens s where s.profile_id = v_uid), '[]'::jsonb),
               'reading_language', p.reading_language,
               'drinks', coalesce(to_jsonb(p.drinks), '[]'::jsonb), 'drink_other', p.drink_other,
               'emojis', coalesce(to_jsonb(p.emojis), '[]'::jsonb),
               'hobbies', coalesce(to_jsonb(p.hobbies), '[]'::jsonb), 'hobby_other', p.hobby_other,
               'reading_formats', coalesce(to_jsonb(p.reading_formats), '[]'::jsonb),
               'pets', coalesce(to_jsonb(p.pets), '[]'::jsonb),
               'sub_range', p.sub_range, 'sub_count', p.sub_count,
               'completed_at', p.completed_at, 'created_at', p.created_at, 'updated_at', p.updated_at)
        from public.profiles p
       where p.id = v_uid),

    'books', coalesce((
      select jsonb_agg(jsonb_build_object(
               'kind', b.kind, 'position', b.position, 'title', b.title, 'author', b.author, 'cover', b.cover, 'isbn', b.isbn, 'blurb', b.blurb,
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

    'autobuy_authors', coalesce((
      select jsonb_agg(jsonb_build_object(
               'position', x.position, 'name', x.name, 'ol_key', x.ol_key, 'top_work', x.top_work,
               'created_at', x.created_at, 'updated_at', x.updated_at)
             order by x.position)
        from public.autobuy_authors x
       where x.profile_id = v_uid), '[]'::jsonb),

    'weekends', coalesce((
      select jsonb_agg(jsonb_build_object(
               'name', public.weekend_name(w.title, w.volume),
               'title', w.title, 'volume', w.volume,
               'starts_on', w.starts_on, 'ends_on', w.ends_on, 'location', w.location)
             order by w.starts_on desc, public.weekend_name(w.title, w.volume))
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
                          'read_at', m.read_at,
                          -- The message this one answers (#r10): its id, or null.
                          'reply_to', m.reply_to)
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
                                          'reado', h.reado, 'tiktok', h.tiktok, 'fable', h.fable, 'bookie', h.bookie,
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
                                'feed_comments', n.feed_comments, 'feed_replies', n.feed_replies,
                                'feed_reactions', n.feed_reactions, 'feed_poll_ended', n.feed_poll_ended,
                                'feed_pinned', n.feed_pinned, 'feed_friend_posts', n.feed_friend_posts, 'orga_mail', n.orga_mail,
                                'updated_at', n.updated_at)
        from public.get_notification_prefs() n),

    'push_devices', coalesce((
      select jsonb_agg(jsonb_build_object('created_at', s.created_at, 'user_agent', s.user_agent,
                                          'last_used_at', s.last_used_at)
             order by s.created_at, s.id)
        from public.push_subscriptions s
       where s.profile_id = v_uid), '[]'::jsonb),

    'feed_posts', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id,
               'kind', p.kind,
               'visibility', p.visibility,
               'body', p.body,
               'images', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'position', i.position, 'kind', i.media_kind, 'path', i.path,
                          'width', i.width, 'height', i.height)
                        order by i.position)
                   from public.feed_post_images i
                  where i.post_id = p.id), '[]'::jsonb),
               'created_at', p.created_at,
               'edited_at', p.edited_at,
               'pinned', p.pinned_at is not null,
               'hidden_by_orga', p.hidden_at is not null,
               'book', case when p.kind = 'book' then (
                 select jsonb_build_object(
                          'status', b.status, 'title', b.book_title, 'author', b.book_author, 'cover', b.book_cover,
                          'isbn', b.book_isbn, 'blurb', b.book_blurb,
                          'progress_page', b.progress_page, 'page_count', b.page_count,
                          'rating', b.rating, 'verdict', b.verdict, 'starts_on', b.starts_on,
                          'quote', b.quote, 'quote_page', b.quote_page,
                          'joiners', (select count(*)::int from public.feed_book_joins j where j.post_id = b.post_id))
                   from public.feed_book_posts b
                  where b.post_id = p.id) end,
               'poll', case when p.kind = 'poll' then (
                 select jsonb_build_object(
                          'question', f.question, 'multi', f.multi, 'ends_at', f.ends_at, 'closed_at', f.closed_at,
                          'options', coalesce((
                            select jsonb_agg(jsonb_build_object(
                                     'label', o.label, 'book_title', o.book_title, 'book_author', o.book_author,
                                     'book_cover', o.book_cover,
                                     'votes', (select count(*)::int from public.feed_poll_votes v where v.option_id = o.id))
                                   order by o.position)
                              from public.feed_poll_options o
                             where o.post_id = f.post_id), '[]'::jsonb))
                   from public.feed_polls f
                  where f.post_id = p.id) end)
             order by p.created_at, p.id)
        from public.feed_posts p
       where p.author_id = v_uid), '[]'::jsonb),

    'feed_reactions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'post_created_at', p.created_at,
               'post_author_name', pa.name,
               'emoji', r.emoji,
               'created_at', r.created_at)
             order by r.created_at, r.post_id)
        from public.feed_reactions r
        join public.feed_posts p on p.id = r.post_id
        left join public.profiles pa on pa.id = p.author_id
       where r.account_id = v_uid), '[]'::jsonb),

    'feed_comments', coalesce((
      select jsonb_agg(jsonb_build_object(
               'post_created_at', p.created_at,
               'post_author_name', pa.name,
               'is_reply', c.parent_id is not null,
               'body', c.body,
               'gif_url', case when c.deleted_at is null then c.media_url end,
               'created_at', c.created_at,
               'edited_at', c.edited_at,
               'deleted', c.deleted_at is not null,
               'hidden_by_orga', c.hidden_at is not null)
             order by c.created_at, c.id)
        from public.feed_comments c
        join public.feed_posts p on p.id = c.post_id
        left join public.profiles pa on pa.id = p.author_id
       where c.author_id = v_uid), '[]'::jsonb),

    'feed_poll_votes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'post_created_at', p.created_at,
               'post_author_name', pa.name,
               'question', f.question,
               'option', coalesce(o.label, o.book_title),
               'option_author', o.book_author,
               'created_at', v.created_at)
             order by v.created_at, v.option_id)
        from public.feed_poll_votes v
        join public.feed_poll_options o on o.id = v.option_id
        join public.feed_polls f on f.post_id = v.post_id
        join public.feed_posts p on p.id = v.post_id
        left join public.profiles pa on pa.id = p.author_id
       where v.voter_id = v_uid), '[]'::jsonb),

    'feed_book_joins', coalesce((
      select jsonb_agg(jsonb_build_object(
               'post_created_at', p.created_at,
               'post_author_name', pa.name,
               'book_title', b.book_title,
               'book_author', b.book_author,
               'created_at', j.created_at)
             order by j.created_at, j.post_id)
        from public.feed_book_joins j
        join public.feed_book_posts b on b.post_id = j.post_id
        join public.feed_posts p on p.id = j.post_id
        left join public.profiles pa on pa.id = p.author_id
       where j.account_id = v_uid), '[]'::jsonb)
  );
end;
$$;
comment on function public.export_my_data() is
  'Everything the database holds about the caller as one JSON document (#21, format trappist-export-1): '
  'account (email, role, is_host, hidden, in_suggestions, consent, invite used), profile (her birth_date, job, the second place (city2/lat2/lng2) and the "Mehr über dich" fields included, among them Lese-Format, Haustiere and SuB-Höhe, top_screen_covers: the poster path of each top_screens title or null), books (top, hate, sub; with the path of each cover in covers), autobuy_authors (Auto-Buy-Autor:innen: name, Open Library key, best-known work), screens (Serien & Filme: title, TMDB kind and id, year, the path of the poster in covers), '
  'weekends (how each one reads — her own export keeps its number and its title too), connections (with the other member''s name; a request of hers that was declined reads '
  'requested), conversations with all their messages (a number another member shared is left out; a picture as its '
  'kind, its path in chat-media (a GIF from KLIPY: its address there, "url") and its size; a voice message its path, length in ms and waveform, never the audio; a reply the id of the message it answers, "reply_to", null otherwise), her reactions (the emoji and the message they are on: '
  'its conversation and time), her Feed posts (text, visibility, when posted and edited; a photo post its photos: kind, path in feed-media and size, never the bytes), her reactions on posts (the emoji, the post''s time and author) and her comments (text, the address of a GIF at KLIPY, whether a reply, when written and edited, the post''s time and author; one she deleted reads as deleted, without its text), her votes in polls (the post''s time and author, the question, the option she chose and when; a poll of hers its question, options and how many chose each, never who),, her book posts (the book, status, page, stars, verdict, start day, passage; how many joined, never who), the buddy reads she joined (the book, the post''s time and author, when), her '
  'phone, her external links: Instagram, Goodreads, READO, TikTok, Fable, Bookie (handles), her blocks, notification settings (the Feed''s included), the devices she gets push notifications on (added, last '
  'confirmed, browser; never the address or keys). Never another member''s private data (no date of birth, '
  'no number), never reports. Raises not_signed_in.';
