-- A DDL that cannot get its lock fails fast instead of queueing members behind it (audit 2026-10-14, #7).
set lock_timeout = '3s';

-- Two optional profile fields from the members' wishes (test round 10, „Neues Feld: Stadt, in der man gerne mal für
-- eine Zeit leben möchte“ and „Neues Feld: Ein Buch, das man jedem empfehlen würde“):
--
--   profiles.dream_city          the city she would like to live in for a while: plain text, 1–60 characters, trimmed,
--                                null when not given. No coordinates, not on the map and not in matching (the
--                                matching cache does not watch the column), shown on the profile like her Beruf: through
--                                member_profile(), the gate every other profile field passes.
--   public.recommended_books     the one book she would recommend to everyone: title, author, our copy of the cover
--                                (a path in the public bucket `covers`), ISBN and Klappentext as books keeps them, and
--                                an optional sentence why (note, 1–200 characters). One row per member (profile_id is
--                                the key). Her own row by RLS, other members through member_profile(); written through
--                                set_recommended_book() only (no insert/update/delete grant), as public.autobuy_authors.
--                                Not a `books` row: the matching cache watches every write to books, and her pick is
--                                no input to a match.
--   set_recommended_book()       replaces the row (or clears it); a book she picked again without a cover, ISBN or
--                                Klappentext keeps what the recommendation or her Lieblingsbücher already hold for that
--                                title and author, so changing only her sentence needs no new cover.
--
-- Rebuilt from their latest definitions on main, everything else stays as it is: profiles_prepare(), member_profile()
-- and export_my_data() (20270426120000_profile_second_location.sql: city2, lat2 and lng2 stay), admin_member()
-- (20270405120000_weekend_title.sql: the weekend names stay).

-- ------------------------------------------------------------- profiles.dream_city

alter table public.profiles add column dream_city text;

alter table public.profiles
  add constraint profiles_dream_city_len check (dream_city is null or char_length(dream_city) between 1 and 60);

comment on column public.profiles.dream_city is
  'The city she would like to live in for a while (optional): plain text, 1–60 characters, trimmed by '
  'profiles_prepare(). No coordinates, not on the map, not in matching. Read by other members through member_profile().';

grant select (dream_city) on public.profiles to authenticated;
grant update (dream_city) on public.profiles to authenticated;

-- ------------------------------------------------------------ profiles_prepare

-- As in 20270426120000_profile_second_location.sql (the second place stays), plus dream_city (trimmed, blank is absent, at most 60).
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
  new.dream_city  := nullif(btrim(new.dream_city), '');
  new.drink_other := nullif(btrim(new.drink_other), '');
  new.hobby_other := nullif(btrim(new.hobby_other), '');
  new.top_screens := public.clean_text_list(new.top_screens);
  new.emojis      := public.clean_text_list(new.emojis);
  new.drinks      := nullif(new.drinks, '{}');
  new.hobbies     := nullif(new.hobbies, '{}');

  if new.job is not null and char_length(new.job) > 60 then
    raise exception 'job_too_long' using errcode = 'check_violation';
  end if;

  if new.dream_city is not null and char_length(new.dream_city) > 60 then
    raise exception 'dream_city_too_long' using errcode = 'check_violation';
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

-- ------------------------------------------------------- public.recommended_books

create table public.recommended_books (
  profile_id uuid primary key references public.profiles on delete cascade,
  title      text not null,
  author     text,
  cover      text,
  isbn       text,
  blurb      text,
  note       text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint recommended_books_title_len check (char_length(title) between 1 and 200),
  constraint recommended_books_author_len check (author is null or char_length(author) between 1 and 200),
  constraint recommended_books_cover_path check (cover is null or cover ~ '^books/[0-9a-f]{32}\.(jpg|png|webp)$'),
  constraint recommended_books_isbn_valid check (isbn is null or isbn ~ '^([0-9]{13}|[0-9]{9}[0-9Xx])$'),
  constraint recommended_books_blurb_len check (blurb is null or char_length(blurb) between 1 and 2000),
  constraint recommended_books_note_len check (note is null or char_length(note) between 1 and 200)
);

comment on table public.recommended_books is
  'The one book a member would recommend to everyone: title, author, cover (a path in the public bucket covers, books/'
  '<32 hex>.jpg|png|webp), isbn and blurb as public.books keeps them, and note, her sentence why (1–200 characters). '
  'Read as her own through RLS, by others through member_profile(); written through set_recommended_book(), never '
  'directly. Not a matching input.';

create trigger recommended_books_touch_updated_at
  before update on public.recommended_books
  for each row execute function public.touch_updated_at();

alter table public.recommended_books enable row level security;
revoke all on public.recommended_books from public, anon, authenticated;
grant select on public.recommended_books to authenticated;

create policy recommended_books_select_own on public.recommended_books
  for select to authenticated using (profile_id = (select auth.uid()));

-- ------------------------------------------------------- set_recommended_book

create or replace function public.set_recommended_book(p_item jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid    uuid := auth.uid();
  v_title  text;
  v_author text;
  v_cover  text;
  v_isbn   text;
  v_blurb  text;
  v_note   text;
begin
  if v_uid is null or not exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  -- null (or JSON null) clears the recommendation.
  if p_item is null or jsonb_typeof(p_item) = 'null' then
    delete from public.recommended_books where profile_id = v_uid;
    return;
  end if;
  if jsonb_typeof(p_item) <> 'object' then
    raise exception 'recommend_item_invalid' using errcode = 'check_violation';
  end if;

  v_title := btrim(coalesce(p_item ->> 'title', ''));
  -- A blank title is the empty form: nothing to keep.
  if v_title = '' then
    delete from public.recommended_books where profile_id = v_uid;
    return;
  end if;
  v_author := nullif(btrim(coalesce(p_item ->> 'author', '')), '');
  v_cover  := nullif(p_item ->> 'cover', '');
  v_isbn   := nullif(regexp_replace(coalesce(p_item ->> 'isbn', ''), '[^0-9Xx]', '', 'g'), '');
  v_blurb  := nullif(btrim(coalesce(p_item ->> 'blurb', '')), '');
  v_note   := nullif(btrim(coalesce(p_item ->> 'note', '')), '');

  -- The same book again, without what the search gave it: what she already has for that title and author
  -- (this recommendation first, then her books) stays.
  if v_cover is null or v_isbn is null or v_blurb is null then
    select coalesce(v_cover, (array_agg(k.cover order by k.rank) filter (where k.cover is not null))[1]),
           coalesce(v_isbn, (array_agg(k.isbn order by k.rank) filter (where k.isbn is not null))[1]),
           coalesce(v_blurb, (array_agg(k.blurb order by k.rank) filter (where k.blurb is not null))[1])
      into v_cover, v_isbn, v_blurb
      from (select r.title, r.author, r.cover, r.isbn, r.blurb, 0 as rank
              from public.recommended_books r where r.profile_id = v_uid
            union all
            select b.title, b.author, b.cover, b.isbn, b.blurb, 1
              from public.books b where b.profile_id = v_uid) k
     where k.title = v_title and k.author is not distinct from v_author;
  end if;

  insert into public.recommended_books (profile_id, title, author, cover, isbn, blurb, note)
  values (v_uid, v_title, v_author, v_cover, v_isbn, v_blurb, v_note)
  on conflict (profile_id) do update
     set title = excluded.title, author = excluded.author, cover = excluded.cover,
         isbn = excluded.isbn, blurb = excluded.blurb, note = excluded.note;
end;
$$;

comment on function public.set_recommended_book(jsonb) is
  'Replaces the caller''s recommended book with p_item, a JSON object {title, author?, cover?, isbn?, blurb?, note?} '
  '(cover: a path in the bucket `covers`; note: her sentence why, up to 200 characters). Null, JSON null or a blank '
  'title clears it. Without a cover, ISBN or Klappentext, what she already has for that title and author stays. '
  'Raises recommend_item_invalid for anything but an object, the constraint of a field that is too long or malformed '
  '(recommended_books_*), not_signed_in. Atomic.';

revoke all on function public.set_recommended_book(jsonb) from public, anon;
grant execute on function public.set_recommended_book(jsonb) to authenticated;

-- ------------------------------------------------------------ member_profile

-- As in 20270426120000_profile_second_location.sql (city2 stays), plus dream_city and recommended_book.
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
  weekends        jsonb,
  dream_city      text,
  recommended_book jsonb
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
                    where pw.profile_id = p.id), '[]'::jsonb),
         p.dream_city,
         (select jsonb_build_object('title', r.title, 'author', r.author, 'cover', r.cover, 'isbn', r.isbn,
                                    'blurb', r.blurb, 'note', r.note)
            from public.recommended_books r where r.profile_id = p.id)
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
  'its title if it has one, else „Volume N“, the app''s public.weekend_name rule), dream_city (the city she would like to '
  'live in for a while, text, null when not given) and recommended_book ({title, author, cover, isbn, blurb, note}, the one '
  'book she would recommend to everyone, null when not given). No row when the caller '
  'may not see her (member_visible) — indistinguishable from no such member. Never an accounts field, no phone.';

revoke all on function public.member_profile(uuid) from public, anon;
grant execute on function public.member_profile(uuid) to authenticated;

-- ------------------------------------------------------------ admin_member

-- As in 20270405120000_weekend_title.sql, plus dream_city and the recommended book (title, author, her sentence).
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
           'weekend_titles', coalesce((select jsonb_agg(public.weekend_name(w.title, w.volume)
                                          order by w.starts_on desc, public.weekend_name(w.title, w.volume))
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
           'reado', h.reado, 'tiktok', h.tiktok, 'fable', h.fable, 'bookie', h.bookie,
           'banned', a.banned_at is not null, 'banned_at', a.banned_at, 'banned_by', a.banned_by,
           'banned_by_name', public.account_label(a.banned_by), 'ban_reason', a.ban_reason,
           'reports', (select count(*)::int from public.reports r where r.reported_id = a.id),
           'open_reports', (select count(*)::int from public.reports r
                             where r.reported_id = a.id and r.resolved_at is null))
         || jsonb_build_object(
           'reading_formats', coalesce(to_jsonb(p.reading_formats), '[]'::jsonb),
           'pets', coalesce(to_jsonb(p.pets), '[]'::jsonb),
           'sub_range', p.sub_range, 'sub_count', p.sub_count,
           'dream_city', p.dream_city,
           'recommended_book', (select jsonb_build_object('title', r.title, 'author', r.author, 'note', r.note)
                                  from public.recommended_books r where r.profile_id = a.id),
           'autobuy_authors', coalesce((select jsonb_agg(jsonb_build_object('name', x.name, 'ol_key', x.ol_key, 'top_work', x.top_work)
                                                         order by x.position)
                                          from public.autobuy_authors x where x.profile_id = a.id), '[]'::jsonb))
         || jsonb_build_object(
           'connections', coalesce((
             select jsonb_agg(jsonb_build_object(
                      'id', o.id, 'name', o.name, 'avatar_path', o.avatar_path, 'updated_at', o.updated_at,
                      'since', cp.since,
                      'volumes', o.volumes,
                      'shared_volumes', coalesce((select jsonb_agg(v order by v)
                                                    from jsonb_array_elements(o.volumes) v
                                                   where v in (select jsonb_array_elements(mine.volumes))), '[]'::jsonb),
                      'weekends', o.weekends,
                      'shared_weekends', coalesce((select jsonb_agg(v order by v)
                                                     from jsonb_array_elements(o.weekends) v
                                                    where v in (select jsonb_array_elements(mine.weekends))), '[]'::jsonb))
                    order by cp.since desc, o.name)
               from public.admin_connection_pairs() cp
               cross join lateral (
                 select p2.id, p2.name, p2.avatar_path, p2.updated_at,
                        coalesce((select jsonb_agg(w.volume order by w.volume)
                                    from public.profile_weekends pw
                                    join public.weekends w on w.id = pw.weekend_id
                                   where pw.profile_id = p2.id), '[]'::jsonb) as volumes,
                        coalesce((select jsonb_agg(public.weekend_name(w.title, w.volume)
                                                   order by w.volume nulls last, public.weekend_name(w.title, w.volume))
                                    from public.profile_weekends pw
                                    join public.weekends w on w.id = pw.weekend_id
                                   where pw.profile_id = p2.id), '[]'::jsonb) as weekends
                   from public.profiles p2 where p2.id = cp.other_id) o
               cross join lateral (
                 select coalesce((select jsonb_agg(w.volume order by w.volume)
                                    from public.profile_weekends pw
                                    join public.weekends w on w.id = pw.weekend_id
                                   where pw.profile_id = a.id), '[]'::jsonb) as volumes,
                        coalesce((select jsonb_agg(public.weekend_name(w.title, w.volume)
                                                   order by w.volume nulls last, public.weekend_name(w.title, w.volume))
                                    from public.profile_weekends pw
                                    join public.weekends w on w.id = pw.weekend_id
                                   where pw.profile_id = a.id), '[]'::jsonb) as weekends) mine
              where cp.member_id = a.id), '[]'::jsonb))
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
  'label}), profile (name, photo, city, birth_date, age, weekend_titles — how each weekend reads, from '
  'public.weekend_name —, weekends [{id, title, starts_on, ends_on, is_active, volume}], genres, books, bio, job; '
  '"Mehr über dich": sub_books, screens (title, kind, tmdb_id, year) and top_screens, reading_language, drinks '
  '(+ drink_other), emojis, hobbies (+ hobby_other), reading_formats, pets, sub_range, sub_count, autobuy_authors, dream_city, recommended_book {title, author, note}), '
  'her connections (id, name, photo, since, volumes and shared_volumes — the numbers of her Volume weekends; '
  'weekends and shared_weekends — how each one reads, a weekend with a title among them). Never a phone, '
  'never her chats. Raises admin_member_unavailable, admin_only.';

-- ------------------------------------------------------------ export_my_data

-- As in 20270426120000_profile_second_location.sql (city2, lat2 and lng2 stay), plus dream_city and recommended_book.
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
               'sub_range', p.sub_range, 'sub_count', p.sub_count, 'dream_city', p.dream_city,
               'completed_at', p.completed_at, 'created_at', p.created_at, 'updated_at', p.updated_at)
        from public.profiles p
       where p.id = v_uid),

    'recommended_book', (
      select jsonb_build_object(
               'title', r.title, 'author', r.author, 'cover', r.cover, 'isbn', r.isbn, 'blurb', r.blurb, 'note', r.note,
               'created_at', r.created_at, 'updated_at', r.updated_at)
        from public.recommended_books r
       where r.profile_id = v_uid),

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
  'account (email, role, is_host, hidden, in_suggestions, consent, invite used), profile (her birth_date, job, the second place (city2/lat2/lng2) and the "Mehr über dich" fields included, among them Lese-Format, Haustiere and SuB-Höhe, dream_city (the city she would like to live in for a while), top_screen_covers: the poster path of each top_screens title or null), books (top, hate, sub; with the path of each cover in covers), recommended_book (the one book she recommends to everyone: title, author, cover path, ISBN, Klappentext, her sentence), autobuy_authors (Auto-Buy-Autor:innen: name, Open Library key, best-known work), screens (Serien & Filme: title, TMDB kind and id, year, the path of the poster in covers), '
  'weekends (how each one reads — her own export keeps its number and its title too), connections (with the other member''s name; a request of hers that was declined reads '
  'requested), conversations with all their messages (a number another member shared is left out; a picture as its '
  'kind, its path in chat-media (a GIF from KLIPY: its address there, "url") and its size; a voice message its path, length in ms and waveform, never the audio; a reply the id of the message it answers, "reply_to", null otherwise), her reactions (the emoji and the message they are on: '
  'its conversation and time), her Feed posts (text, visibility, when posted and edited; a photo post its photos: kind, path in feed-media and size, never the bytes), her reactions on posts (the emoji, the post''s time and author) and her comments (text, the address of a GIF at KLIPY, whether a reply, when written and edited, the post''s time and author; one she deleted reads as deleted, without its text), her votes in polls (the post''s time and author, the question, the option she chose and when; a poll of hers its question, options and how many chose each, never who),, her book posts (the book, status, page, stars, verdict, start day, passage; how many joined, never who), the buddy reads she joined (the book, the post''s time and author, when), her '
  'phone, her external links: Instagram, Goodreads, READO, TikTok, Fable, Bookie (handles), her blocks, notification settings (the Feed''s included), the devices she gets push notifications on (added, last '
  'confirmed, browser; never the address or keys). Never another member''s private data (no date of birth, '
  'no number), never reports. Raises not_signed_in.';
