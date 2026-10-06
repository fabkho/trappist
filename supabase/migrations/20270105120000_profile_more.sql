-- "Mehr über dich": optional profile fields (spec 4.2, 4.5; Nina's test, owner's decisions).
--
-- Members can tell more about themselves. Every field here is optional and
-- stored structured (keys for the suggestions, free text only for "Andere"),
-- because a later matching feature will compare profiles field by field:
--
--   profiles.top_screens       Top 3 Serien & Filme: up to three titles (1–120)
--   books, kind 'sub'          SuB-Leichen: up to three books, like top/hate
--   profiles.reading_language  Lesesprache: de | en | mixed
--   profiles.drinks            Drink der Wahl: up to three keys (+ drink_other for 'andere')
--   profiles.emojis            Top 3 Lieblings-Emojis: up to three, each exactly one emoji
--   profiles.hobbies           Hobbys: up to five keys (+ hobby_other for 'andere')
--   profile_handles            Instagram and a Goodreads/READO name: visible only to
--                              members she is connected with (member_handles), never
--                              a column anybody can select
--
-- The public ones are profile columns and so behind the profile gate like
-- every other field (own row, or member_visible). The two handles live in a
-- table nobody reads directly: she writes them with set_handles(), and
-- member_handles(id) answers her about herself, and about another member only
-- while the two are connected (an accepted connection) and see each other
-- (visible_between both ways: no block, neither banned). The Orga reads them
-- on the member page like other fields (admin_member). Export and account
-- deletion (cascades from profiles) cover all of it.
--
-- The wizard gains a last, optional step "more" (after bio); completing a
-- profile asks for none of this.

-- --------------------------------------------------------------- helpers

-- A list of short texts as the profile keeps one: null, or one to p_max
-- distinct entries of 1 to p_len characters, no null among them.
create or replace function public.text_list_ok(p_list text[], p_max integer, p_len integer)
returns boolean
language sql
immutable
set search_path = public, pg_catalog
as $$
  select p_list is null
      or (cardinality(p_list) between 1 and p_max
          and array_position(p_list, null) is null
          and not exists (select 1 from unnest(p_list) as t(v) where char_length(t.v) not between 1 and p_len)
          and cardinality(p_list) = (select count(distinct t.v) from unnest(p_list) as t(v)));
$$;

comment on function public.text_list_ok(text[], integer, integer) is
  'Whether p_list is null or 1..p_max distinct, non-null entries of 1..p_len characters. For the profile''s '
  'list constraints.';

revoke all on function public.text_list_ok(text[], integer, integer) from public, anon;
grant execute on function public.text_list_ok(text[], integer, integer) to authenticated;

-- Trimmed entries, blanks dropped, and nothing left is null ("not given").
create or replace function public.clean_text_list(p_list text[])
returns text[]
language sql
immutable
set search_path = public, pg_catalog
as $$
  select nullif(coalesce(array_agg(btrim(t.v) order by t.ord)
                           filter (where nullif(btrim(t.v), '') is not null), '{}'), '{}')
    from unnest(p_list) with ordinality as t(v, ord);
$$;

revoke all on function public.clean_text_list(text[]) from public, anon;
grant execute on function public.clean_text_list(text[]) to authenticated;

-- A code point that starts an emoji (close to Unicode's Extended_Pictographic,
-- without the regional indicators and skin tones, which only ever follow or
-- pair). Postgres's regular expressions know no Unicode properties, hence the
-- ranges; web/app/data/more.ts walks the same ones.
create or replace function public.emoji_base(c integer)
returns boolean
language sql
immutable
set search_path = public, pg_catalog
as $$
  select c in (169, 174, 8252, 8265, 8482, 8505, 9410, 10548, 10549, 12336, 12349, 12951, 12953)
      or c between 8596 and 8618
      or c between 8986 and 9215
      or c between 9642 and 9726
      or c between 9728 and 10175
      or c between 11013 and 11093
      or (c between 126976 and 129791
          and c not between 127462 and 127487
          and c not between 127995 and 127999);
$$;

revoke all on function public.emoji_base(integer) from public, anon;
grant execute on function public.emoji_base(integer) to authenticated;

-- Exactly one emoji as a phone's keyboard types it: a keycap (1️⃣), a flag
-- (two regional indicators), or pictographs joined by ZWJ, each with optional
-- variation selectors, a skin tone and tag characters (🏴󠁧󠁢󠁳󠁣󠁴󠁿).
create or replace function public.is_single_emoji(p text)
returns boolean
language plpgsql
immutable
set search_path = public, pg_catalog
as $$
declare
  cps integer[];
  n integer;
  i integer := 1;
begin
  if p is null or p = '' or char_length(p) > 16 then
    return false;
  end if;
  select array_agg(ascii(t.ch) order by t.ord) into cps
    from regexp_split_to_table(p, '') with ordinality as t(ch, ord);
  n := cardinality(cps);

  -- Keycap: digit, # or *, an optional VS16, the combining keycap.
  if n between 2 and 3 and (cps[1] between 48 and 57 or cps[1] in (35, 42)) and cps[n] = 8419
     and (n = 2 or cps[2] = 65039) then
    return true;
  end if;
  -- Flag: two regional indicators.
  if n = 2 and cps[1] between 127462 and 127487 and cps[2] between 127462 and 127487 then
    return true;
  end if;

  loop
    if not public.emoji_base(cps[i]) then
      return false;
    end if;
    i := i + 1;
    while i <= n and (cps[i] in (65038, 65039) or cps[i] between 127995 and 127999
                      or cps[i] between 917536 and 917631) loop
      i := i + 1;
    end loop;
    if i > n then
      return true;
    end if;
    -- Only a zero-width joiner may lead on to the next pictograph.
    if cps[i] <> 8205 or i = n then
      return false;
    end if;
    i := i + 1;
  end loop;
end;
$$;

comment on function public.is_single_emoji(text) is
  'Whether p is exactly one emoji (a keycap, a flag, or ZWJ-joined pictographs with variation selectors, '
  'skin tones and tags). For profiles_emojis_valid; web/app/data/more.ts mirrors it.';

revoke all on function public.is_single_emoji(text) from public, anon;
grant execute on function public.is_single_emoji(text) to authenticated;

create or replace function public.emojis_ok(p_emojis text[])
returns boolean
language sql
immutable
set search_path = public, pg_catalog
as $$
  select p_emojis is null
      or (public.text_list_ok(p_emojis, 3, 16)
          and not exists (select 1 from unnest(p_emojis) as t(v) where not public.is_single_emoji(t.v)));
$$;

revoke all on function public.emojis_ok(text[]) from public, anon;
grant execute on function public.emojis_ok(text[]) to authenticated;

-- ------------------------------------------------------- profile columns

alter table public.profiles
  add column top_screens      text[],
  add column reading_language text,
  add column drinks           text[],
  add column drink_other      text,
  add column emojis           text[],
  add column hobbies          text[],
  add column hobby_other      text;

alter table public.profiles
  add constraint profiles_top_screens_valid check (public.text_list_ok(top_screens, 3, 120)),
  add constraint profiles_reading_language_known check (reading_language is null or reading_language in ('de', 'en', 'mixed')),
  add constraint profiles_drinks_count check (drinks is null or cardinality(drinks) between 1 and 3),
  add constraint profiles_drinks_known check (drinks is null or drinks <@ array['kaffee', 'matcha', 'tee', 'red-bull', 'andere']),
  add constraint profiles_drinks_distinct check (drinks is null or public.genres_are_distinct(drinks)),
  add constraint profiles_drink_other_required check ((drink_other is not null) = coalesce('andere' = any(drinks), false)),
  add constraint profiles_drink_other_len check (drink_other is null or char_length(drink_other) between 1 and 40),
  add constraint profiles_emojis_valid check (public.emojis_ok(emojis)),
  add constraint profiles_hobbies_count check (hobbies is null or cardinality(hobbies) between 1 and 5),
  add constraint profiles_hobbies_known check (hobbies is null or hobbies <@ array[
    'laufen', 'yoga', 'wandern', 'radfahren', 'schwimmen', 'kochen', 'backen', 'reisen', 'handarbeit',
    'musik', 'fotografie', 'garten', 'malen', 'tanzen', 'andere']),
  add constraint profiles_hobbies_distinct check (hobbies is null or public.genres_are_distinct(hobbies)),
  add constraint profiles_hobby_other_required check ((hobby_other is not null) = coalesce('andere' = any(hobbies), false)),
  add constraint profiles_hobby_other_len check (hobby_other is null or char_length(hobby_other) between 1 and 40);

alter table public.profiles drop constraint profiles_wizard_step_known;
alter table public.profiles add constraint profiles_wizard_step_known
  check (wizard_step is null or wizard_step in ('about', 'photo', 'weekends-genre', 'top', 'hate', 'bio', 'more'));

comment on column public.profiles.top_screens is
  'Top 3 Serien & Filme: up to three titles (1–120 characters), in her order. Null: not given.';
comment on column public.profiles.reading_language is
  'Lesesprache: de (Deutsch), en (Englisch) or mixed (gemischt). Null: not given.';
comment on column public.profiles.drinks is
  'Drink der Wahl: up to three keys (kaffee, matcha, tee, red-bull, andere); drink_other is her own word for '
  'andere. The German labels live in the web data layer (app/data/more.ts).';
comment on column public.profiles.emojis is
  'Top 3 Lieblings-Emojis: up to three, each exactly one emoji (is_single_emoji), distinct.';
comment on column public.profiles.hobbies is
  'Hobbys: up to five keys from the list in app/data/more.ts (and profiles_hobbies_known); hobby_other is her '
  'own word for andere.';

-- Members read and write the new columns like the other profile fields; the
-- gate policies on profiles decide whose rows.
grant select (top_screens, reading_language, drinks, drink_other, emojis, hobbies, hobby_other)
  on public.profiles to authenticated;
grant update (top_screens, reading_language, drinks, drink_other, emojis, hobbies, hobby_other)
  on public.profiles to authenticated;

-- ------------------------------------------------------------ write rules

-- As in 20261215130000_birth_date.sql, plus the new fields (blank is absent,
-- an empty list is "not given", her own word goes with "andere") and the step
-- "more".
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
  new.genre_other := nullif(btrim(new.genre_other), '');
  new.bio         := nullif(btrim(new.bio), '');
  new.drink_other := nullif(btrim(new.drink_other), '');
  new.hobby_other := nullif(btrim(new.hobby_other), '');
  new.top_screens := public.clean_text_list(new.top_screens);
  new.emojis      := public.clean_text_list(new.emojis);
  new.drinks      := nullif(new.drinks, '{}');
  new.hobbies     := nullif(new.hobbies, '{}');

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

  if tg_op = 'UPDATE' and old.wizard_step is not null
     and (new.wizard_step is null
          or array_position(steps, new.wizard_step) < array_position(steps, old.wizard_step)) then
    new.wizard_step := old.wizard_step;
  end if;

  return new;
end;
$$;

-- ------------------------------------------------------------ SuB-Leichen

-- A third list of books: the ones lying unread for too long ("Stapel
-- ungelesener Bücher"). Same rows, same rules, same set_books().
alter table public.books drop constraint books_kind_known;
alter table public.books add constraint books_kind_known check (kind in ('top', 'hate', 'sub'));

comment on table public.books is
  'A member''s top three (kind = top), up to three she could not stand (kind = hate) and up to three lying '
  'unread for too long (kind = sub, SuB-Leichen), in order. Replaced a list at a time through set_books().';

-- As in 20261010130000_books.sql, with 'sub'.
create or replace function public.set_books(p_kind text, p_items jsonb)
returns void
language plpgsql
security invoker
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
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
  if jsonb_array_length(p_items) > 3 then
    raise exception 'books_too_many' using errcode = 'check_violation';
  end if;

  if p_kind = 'top' and jsonb_array_length(p_items) = 0
     and exists (select 1 from public.profiles where id = v_uid and completed_at is not null) then
    raise exception 'top_books_required' using errcode = 'check_violation';
  end if;

  delete from public.books where profile_id = v_uid and kind = p_kind;

  insert into public.books (profile_id, kind, position, title, author)
  select v_uid, p_kind, t.ord::smallint,
         coalesce(t.item ->> 'title', ''), t.item ->> 'author'
  from jsonb_array_elements(p_items) with ordinality as t(item, ord);
end;
$$;

comment on function public.set_books(text, jsonb) is
  'Replaces the caller''s list of one kind (top|hate|sub) with p_items, a JSON array of up to three '
  '{title, author?} in display order. Atomic: on any error the old list stays.';

-- ----------------------------------------------------- the two handles

create table public.profile_handles (
  profile_id uuid primary key references public.profiles on delete cascade,
  instagram  text,
  goodreads  text,
  updated_at timestamptz not null default now(),
  constraint profile_handles_instagram_shape check (
    instagram is null or (instagram ~ '^[a-z0-9._]{1,30}$' and instagram !~ '^\.|\.$|\.\.')),
  constraint profile_handles_goodreads_len check (goodreads is null or char_length(goodreads) between 1 and 40),
  constraint profile_handles_something check (instagram is not null or goodreads is not null)
);

comment on table public.profile_handles is
  'Her Instagram handle (normalised: lower case, no @, no URL) and her Goodreads or READO name. Shown only to '
  'members she is connected with (member_handles) and to the Orga (admin_member); never on the map, never in '
  'member_profile(). No grant: written by set_handles(), read through member_handles().';

alter table public.profile_handles enable row level security;
revoke all on public.profile_handles from anon, authenticated;

-- What she types as her Instagram: "@lena.liest", "https://www.instagram.com/lena.liest/?igsh=…",
-- "Lena.Liest" all become "lena.liest"; null when it is no handle (or blank).
create or replace function public.normalise_instagram(p_input text)
returns text
language plpgsql
immutable
set search_path = public, pg_catalog
as $$
declare
  v text := lower(btrim(coalesce(p_input, '')));
begin
  v := regexp_replace(v, '^(https?://)?(www\.|m\.)?(instagram\.com|instagr\.am)/', '');
  v := regexp_replace(v, '[/?#].*$', '');
  v := regexp_replace(v, '^@+', '');
  if v !~ '^[a-z0-9._]{1,30}$' or v ~ '^\.|\.$|\.\.' then
    return null;
  end if;
  return v;
end;
$$;

comment on function public.normalise_instagram(text) is
  'An Instagram handle as typed or pasted (with @, as a profile URL, any case), as the bare lower-case handle, '
  'or null when it is not one: 1–30 of a–z, 0–9, "." and "_", no leading, trailing or double dot. '
  'web/app/data/more.ts mirrors it.';

revoke all on function public.normalise_instagram(text) from public, anon;
grant execute on function public.normalise_instagram(text) to authenticated;

create or replace function public.set_handles(p_instagram text, p_goodreads text)
returns table (instagram text, goodreads text)
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_instagram text;
  v_goodreads text := nullif(btrim(coalesce(p_goodreads, '')), '');
begin
  if v_uid is null or not exists (select 1 from public.profiles p where p.id = v_uid) then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if nullif(btrim(coalesce(p_instagram, '')), '') is not null then
    v_instagram := public.normalise_instagram(p_instagram);
    if v_instagram is null then
      raise exception 'instagram_invalid' using errcode = 'check_violation';
    end if;
  end if;
  if char_length(v_goodreads) > 40 then
    raise exception 'goodreads_too_long' using errcode = 'check_violation';
  end if;

  if v_instagram is null and v_goodreads is null then
    delete from public.profile_handles h where h.profile_id = v_uid;
  else
    insert into public.profile_handles as h (profile_id, instagram, goodreads)
    values (v_uid, v_instagram, v_goodreads)
    on conflict (profile_id) do update
      set instagram = excluded.instagram, goodreads = excluded.goodreads, updated_at = now();
  end if;

  instagram := v_instagram;
  goodreads := v_goodreads;
  return next;
end;
$$;

comment on function public.set_handles(text, text) is
  'Stores (both blank: removes) the caller''s Instagram handle (normalise_instagram) and Goodreads/READO name '
  '(1–40 characters) and returns them as stored. Raises not_signed_in, instagram_invalid, goodreads_too_long.';

revoke all on function public.set_handles(text, text) from public, anon;
grant execute on function public.set_handles(text, text) to authenticated;

create or replace function public.member_handles(p_id uuid)
returns table (instagram text, goodreads text)
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select h.instagram, h.goodreads
    from public.profile_handles h
   where h.profile_id = p_id
     and auth.uid() is not null
     and (p_id = auth.uid()
          or (exists (select 1 from public.connections c
                       where c.status = 'accepted'
                         and ((c.requester_id = auth.uid() and c.addressee_id = p_id)
                              or (c.requester_id = p_id and c.addressee_id = auth.uid())))
              and public.visible_between(auth.uid(), p_id)
              and public.visible_between(p_id, auth.uid())));
$$;

comment on function public.member_handles(uuid) is
  'Instagram and Goodreads/READO of member p_id: her own for the caller herself; another member''s only while '
  'the two are connected (an accepted connection) and see each other (no block either way, neither banned). '
  'No row otherwise, the same as no handles.';

revoke all on function public.member_handles(uuid) from public, anon;
grant execute on function public.member_handles(uuid) to authenticated;

-- ------------------------------------------------------------ member_profile

-- As in 20261215130000_birth_date.sql, plus "Mehr über dich" (not the handles).
drop function public.member_profile(uuid);

create function public.member_profile(p_id uuid)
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
  bio            text,
  is_host        boolean,
  sub_books      jsonb,
  top_screens    text[],
  reading_language text,
  drinks         text[],
  drink_other    text,
  emojis         text[],
  hobbies        text[],
  hobby_other    text
)
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select p.id, p.name, public.age_from(p.birth_date), p.city, p.avatar_path, p.updated_at,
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
         p.bio,
         coalesce((select a.is_host from public.accounts a where a.id = p.id), false),
         coalesce((select jsonb_agg(jsonb_build_object('title', b.title, 'author', b.author) order by b.position)
                     from public.books b
                    where b.profile_id = p.id and b.kind = 'sub'), '[]'::jsonb),
         coalesce(p.top_screens, '{}'::text[]),
         p.reading_language,
         coalesce(p.drinks, '{}'::text[]),
         p.drink_other,
         coalesce(p.emojis, '{}'::text[]),
         coalesce(p.hobbies, '{}'::text[]),
         p.hobby_other
    from public.profiles p
   where p.id = p_id
     and (p.id = auth.uid() or public.member_visible(p.id));
$$;

comment on function public.member_profile(uuid) is
  'What the profile sheet shows of one member: name, age (never the date), city, avatar_path (+ updated_at), '
  'weekend titles, genres (+ genre_other), top and hate books [{title, author}] in order, bio, is_host (the '
  'Gastgeberin), and "Mehr über dich": sub_books [{title, author}], top_screens, reading_language, drinks '
  '(+ drink_other), emojis, hobbies (+ hobby_other); empty lists and null when not given. Never her Instagram '
  'or Goodreads/READO (member_handles, connected only). No row when the caller may not see her (member_visible) — indistinguishable from no such '
  'member. No other accounts field, no phone.';

revoke all on function public.member_profile(uuid) from public, anon;
grant execute on function public.member_profile(uuid) to authenticated;

-- ------------------------------------------------------------- admin_member

-- As in 20261231120000_weekends_from_invites.sql, plus "Mehr über dich" and
-- the two handles: the Orga sees them like the other fields.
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
                                          'id', w.id, 'title', w.title, 'starts_on', w.starts_on,
                                          'ends_on', w.ends_on, 'is_active', w.is_active)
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
           'reading_language', p.reading_language,
           'drinks', coalesce(to_jsonb(p.drinks), '[]'::jsonb), 'drink_other', p.drink_other,
           'emojis', coalesce(to_jsonb(p.emojis), '[]'::jsonb),
           'hobbies', coalesce(to_jsonb(p.hobbies), '[]'::jsonb), 'hobby_other', p.hobby_other,
           'instagram', h.instagram, 'goodreads', h.goodreads,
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
  'ends_on, is_active}], genres, books, bio; "Mehr über dich": sub_books, top_screens, reading_language, drinks '
  '(+ drink_other), emojis, hobbies (+ hobby_other), instagram, goodreads; completed, missing keys), ban (banned, banned_at, banned_by + '
  'name, ban_reason), reports about her (all, open). Never her chats, never her phone. Raises '
  'admin_member_unavailable, admin_only.';

-- ------------------------------------------------------------------- export

-- As in 20261229120000_hidden_admin.sql, plus the new profile fields and the
-- handles (the SuB-Leichen come with the books).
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
               'name', p.name, 'birth_date', p.birth_date, 'city', p.city, 'lat', p.lat, 'lng', p.lng,
               'genres', coalesce(to_jsonb(p.genres), '[]'::jsonb), 'genre_other', p.genre_other,
               'bio', p.bio, 'avatar_path', p.avatar_path, 'wizard_step', p.wizard_step,
               'top_screens', coalesce(to_jsonb(p.top_screens), '[]'::jsonb),
               'reading_language', p.reading_language,
               'drinks', coalesce(to_jsonb(p.drinks), '[]'::jsonb), 'drink_other', p.drink_other,
               'emojis', coalesce(to_jsonb(p.emojis), '[]'::jsonb),
               'hobbies', coalesce(to_jsonb(p.hobbies), '[]'::jsonb), 'hobby_other', p.hobby_other,
               'completed_at', p.completed_at, 'created_at', p.created_at, 'updated_at', p.updated_at)
        from public.profiles p
       where p.id = v_uid),

    'books', coalesce((
      select jsonb_agg(jsonb_build_object(
               'kind', b.kind, 'position', b.position, 'title', b.title, 'author', b.author,
               'created_at', b.created_at, 'updated_at', b.updated_at)
             order by b.kind desc, b.position)
        from public.books b
       where b.profile_id = v_uid), '[]'::jsonb),

    'weekends', coalesce((
      select jsonb_agg(jsonb_build_object(
               'title', w.title, 'starts_on', w.starts_on, 'ends_on', w.ends_on, 'location', w.location)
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

    'phone', (select ph.phone from public.member_phones ph where ph.profile_id = v_uid),

    'handles', (select jsonb_build_object('instagram', h.instagram, 'goodreads', h.goodreads,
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
  'account (email, role, is_host, hidden, consent, invite used), profile (her birth_date and the "Mehr über dich" fields included), books (top, hate, sub), '
  'weekends, connections (with the other member''s name; a request of hers that was declined reads '
  'requested), conversations with all their messages (a number another member shared is left out), her '
  'phone, her Instagram and Goodreads/READO (handles), her blocks, notification settings, the devices she gets push notifications on (added, last '
  'confirmed, browser; never the address or keys). Never another member''s private data (no date of birth, '
  'no number), never reports. Raises not_signed_in.';
