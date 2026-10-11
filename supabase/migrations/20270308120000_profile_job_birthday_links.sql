-- Profil bearbeiten, package P1 (docs: r4-profile-build-plan): data and database for three new things on
-- the profile — Beruf, the birthday (day and month) and five external links.
--
-- It only ADDS (columns, functions, a wider function result); nothing a fixture of another branch writes is
-- refused that was fine before, except that a READO link no longer fits the Goodreads field (see 4).
--
--  1. profiles.job — "Beruf", optional free text, trimmed, 1–60 characters, null when not given. Longer than
--     60 is refused with job_too_long (profiles_prepare), profiles_job_len is the backstop. Other members see
--     it (member_profile).
--  2. member_profile() carries `job` and `birthday`, the day and the month as 'MM-DD' ('03-12'), never the
--     year: members see "36 · 🎂 12. März" now, the year of birth stays the Orga's and her own
--     (own_birth_date(), admin_member()). The map (map_members) keeps showing no birthday.
--  3. profile_handles gains reado, storygraph and tiktok next to instagram and goodreads. Like the other two
--     they are shown only to members she is connected with (member_handles) and to the Orga.
--  4. Goodreads keeps only goodreads.com links (plus the legacy names, left as they are and shown as text).
--     A READO link or name that sat in the Goodreads field moves to `reado` (its name, from
--     reado.app/<lang>/profile/<name>; a READO link that names nobody is dropped, a link to nowhere). The
--     old field "Goodreads oder READO" was one box for both, so a legacy *name* cannot be told apart and
--     stays under Goodreads. goodreads_problem() now refuses a reado.app link (goodreads_link_invalid).
--  5. One normaliser per platform, mirrored in web/app/data/more.ts (normaliseTiktok, normaliseStorygraph,
--     normaliseReado, like normalise_instagram): a profile URL or an @name becomes the bare name.
--
--     The name rules were looked up (2026-10-11):
--       TikTok     2–24 characters of letters, numbers, "_" and "."; the last one is no ".". Case does not
--                  matter, stored lower case. Source: TikTok Support, "Changing your username"
--                  (https://support.tiktok.com/en/getting-started/setting-up-your-profile/changing-your-username).
--       StoryGraph "Lowercase letters, numbers, and underscores only. 3 to 30 characters." (the hint under the
--                  username field of https://app.thestorygraph.com/users/sign_up). Profile:
--                  https://app.thestorygraph.com/profile/<name>.
--       READO      publishes no rule (no sign-up hint, nothing in https://reado.app/de/agb). Its public
--                  profiles (https://reado.app/de/profile/<name>) show names of letters, digits, "_" and "."
--                  (e.g. _readabook_._, test_account2, _t_). The check is therefore the generous one: 1–40 of
--                  letters, digits, ".", "_" and "-", kept as typed (the profile URL may be case sensitive).
--                  Revisit if a member reports a name that READO has and we refuse.
--  6. set_handles takes the five values (the old two-value form is dropped; the new ones default to null),
--     member_handles() answers with all five.
--  7. export_my_data() and admin_member() carry job and the new handles.
--
-- web/app/data/more.ts mirrors the normalisers and goodreads_problem().

-- ------------------------------------------------------------------ 1. Beruf

alter table public.profiles add column job text;

alter table public.profiles
  add constraint profiles_job_len check (job is null or char_length(job) between 1 and 60);

comment on column public.profiles.job is
  'Her Beruf: optional free text, trimmed, 1–60 characters (job_too_long). Null: not given. Other members see it.';

grant select (job) on public.profiles to authenticated;
grant update (job) on public.profiles to authenticated;

-- As in 20270105120000_profile_more.sql, plus job (trimmed, blank is absent, at most 60).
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

  if tg_op = 'UPDATE' and old.wizard_step is not null
     and (new.wizard_step is null
          or array_position(steps, new.wizard_step) < array_position(steps, old.wizard_step)) then
    new.wizard_step := old.wizard_step;
  end if;

  return new;
end;
$$;

-- ------------------------------------------------ 3. the five handles (columns)

alter table public.profile_handles
  add column reado      text,
  add column storygraph text,
  add column tiktok     text;

alter table public.profile_handles drop constraint profile_handles_something;

-- 4. A READO link in the Goodreads field is a READO name: move it. Her name is what follows /profile/.
update public.profile_handles
   set reado = case when goodreads ~* '^(https?://)?(www\.|m\.)?reado\.app/([a-z]{2}/)?profile/[^/?#]'
                    then regexp_replace(
                           regexp_replace(goodreads, '^(https?://)?(www\.|m\.)?reado\.app/([a-z]{2}/)?profile/', '', 'i'),
                           '[/?#].*$', '')
               end,
       goodreads = null
 where goodreads ~* '^(https?://)?(www\.|m\.)?reado\.app(/|$)';

-- A moved value that is no READO name (a link to reado.app/de or the like) leaves nothing behind.
update public.profile_handles
   set reado = null
 where reado is not null and reado !~ '^[A-Za-z0-9._-]{1,40}$';

delete from public.profile_handles
 where instagram is null and goodreads is null and reado is null and storygraph is null and tiktok is null;

-- ------------------------------------------------------------ 5. the normalisers

-- TikTok: "@Lena.Liest", "https://www.tiktok.com/@lena.liest?lang=de" become "lena.liest"; null when it is no
-- username (or blank). 2–24 of a–z, 0–9, "_" and ".", the last one no ".".
create or replace function public.normalise_tiktok(p_input text)
returns text
language plpgsql
immutable
set search_path = public, pg_catalog
as $$
declare
  v text := lower(btrim(coalesce(p_input, '')));
begin
  v := regexp_replace(v, '^(https?://)?(www\.|m\.|vm\.)?tiktok\.com/', '');
  v := regexp_replace(v, '[/?#].*$', '');
  v := regexp_replace(v, '^@+', '');
  if v !~ '^[a-z0-9._]{2,24}$' or v ~ '\.$' then
    return null;
  end if;
  return v;
end;
$$;

comment on function public.normalise_tiktok(text) is
  'A TikTok username as typed or pasted (with @, as a profile URL, any case), as the bare lower-case name, or null '
  'when it is not one: 2–24 of a–z, 0–9, "_" and ".", the last no ".". web/app/data/more.ts mirrors it.';

-- StoryGraph: "@lena_liest", "https://app.thestorygraph.com/profile/lena_liest" become "lena_liest"; null when
-- it is no username. 3–30 of a–z, 0–9 and "_".
create or replace function public.normalise_storygraph(p_input text)
returns text
language plpgsql
immutable
set search_path = public, pg_catalog
as $$
declare
  v text := lower(btrim(coalesce(p_input, '')));
begin
  v := regexp_replace(v, '^(https?://)?(www\.|app\.)?(thestorygraph\.com|storygraph\.com)/profile/', '');
  v := regexp_replace(v, '[/?#].*$', '');
  v := regexp_replace(v, '^@+', '');
  if v !~ '^[a-z0-9_]{3,30}$' then
    return null;
  end if;
  return v;
end;
$$;

comment on function public.normalise_storygraph(text) is
  'A StoryGraph username as typed or pasted (with @, as a profile URL, any case), as the bare lower-case name, or '
  'null when it is not one: 3–30 of a–z, 0–9 and "_". web/app/data/more.ts mirrors it.';

-- READO: "@lena_liest", "https://reado.app/de/profile/lena_liest" become "lena_liest" (case as typed); null
-- when it is no name. 1–40 of letters, digits, ".", "_" and "-" (READO publishes no rule; see the head).
create or replace function public.normalise_reado(p_input text)
returns text
language plpgsql
immutable
set search_path = public, pg_catalog
as $$
declare
  v text := btrim(coalesce(p_input, ''));
begin
  v := regexp_replace(v, '^(https?://)?(www\.|m\.)?reado\.app/([A-Za-z]{2}/)?profile/', '', 'i');
  v := regexp_replace(v, '[/?#].*$', '');
  v := regexp_replace(v, '^@+', '');
  -- A link to reado.app that names nobody (reado.app/de) is no name.
  if v !~ '^[A-Za-z0-9._-]{1,40}$' or v ~* '^(www\.|m\.)?reado\.app$' then
    return null;
  end if;
  return v;
end;
$$;

comment on function public.normalise_reado(text) is
  'A READO name as typed or pasted (with @, as reado.app/<lang>/profile/<name>), as the bare name as typed, or null '
  'when it is not one: 1–40 of letters, digits, ".", "_" and "-". web/app/data/more.ts mirrors it.';

revoke all on function public.normalise_tiktok(text), public.normalise_storygraph(text), public.normalise_reado(text)
  from public, anon;
grant execute on function public.normalise_tiktok(text), public.normalise_storygraph(text),
  public.normalise_reado(text) to authenticated;

-- Goodreads: a link must lead to goodreads.com (a reado.app link is still *meant as a link*, so it is refused
-- rather than read as a name), at most 200 characters; anything else is a (legacy) name, at most 40.
create or replace function public.goodreads_problem(p_value text)
returns text
language sql
immutable
set search_path = public, pg_catalog
as $$
  select case
    when p_value is null then null
    when p_value ~* '^https?://' or p_value ~* '^(www\.|m\.)?(goodreads\.com|reado\.app)(/|$)' then
      case when char_length(p_value) <= 200
             and p_value ~* '^(https?://)?(www\.|m\.)?goodreads\.com(/\S*)?$'
           then null else 'goodreads_link_invalid' end
    when char_length(p_value) > 40 then 'goodreads_too_long'
    else null
  end;
$$;

comment on function public.goodreads_problem(text) is
  'What is wrong with a Goodreads entry, or null: a link (http(s):// or starting with the host) must lead to '
  'goodreads.com (a reado.app link is refused) and be at most 200 characters (goodreads_link_invalid); anything '
  'else is a legacy name of at most 40 (goodreads_too_long). web/app/data/more.ts mirrors it.';

-- -------------------------------------------------------- the five handles (rules)

alter table public.profile_handles
  add constraint profile_handles_reado_shape check (reado is null or reado ~ '^[A-Za-z0-9._-]{1,40}$'),
  add constraint profile_handles_storygraph_shape check (storygraph is null or storygraph ~ '^[a-z0-9_]{3,30}$'),
  add constraint profile_handles_tiktok_shape check (tiktok is null or (tiktok ~ '^[a-z0-9._]{2,24}$' and tiktok !~ '\.$')),
  add constraint profile_handles_something check (
    instagram is not null or goodreads is not null or reado is not null or storygraph is not null
    or tiktok is not null);

comment on table public.profile_handles is
  'Her external links: Instagram, TikTok, StoryGraph and READO as a bare name (normalised by normalise_*), '
  'Goodreads as the link to her profile (stored as given, trimmed; goodreads_problem(); a legacy name stays as '
  'it was). Shown only to members she is connected with (member_handles) and to the Orga (admin_member); never '
  'on the map, never in member_profile(). No grant: written by set_handles(), read through member_handles().';

-- ------------------------------------------------------------ 6. set_handles

drop function public.set_handles(text, text);

create function public.set_handles(
  p_instagram  text,
  p_goodreads  text,
  p_reado      text default null,
  p_storygraph text default null,
  p_tiktok     text default null)
returns table (instagram text, goodreads text, reado text, storygraph text, tiktok text)
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_instagram  text;
  v_goodreads  text := nullif(btrim(coalesce(p_goodreads, '')), '');
  v_reado      text;
  v_storygraph text;
  v_tiktok     text;
  v_problem text;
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
  v_problem := public.goodreads_problem(v_goodreads);
  if v_problem is not null then
    raise exception '%', v_problem using errcode = 'check_violation';
  end if;
  if nullif(btrim(coalesce(p_reado, '')), '') is not null then
    v_reado := public.normalise_reado(p_reado);
    if v_reado is null then
      raise exception 'reado_invalid' using errcode = 'check_violation';
    end if;
  end if;
  if nullif(btrim(coalesce(p_storygraph, '')), '') is not null then
    v_storygraph := public.normalise_storygraph(p_storygraph);
    if v_storygraph is null then
      raise exception 'storygraph_invalid' using errcode = 'check_violation';
    end if;
  end if;
  if nullif(btrim(coalesce(p_tiktok, '')), '') is not null then
    v_tiktok := public.normalise_tiktok(p_tiktok);
    if v_tiktok is null then
      raise exception 'tiktok_invalid' using errcode = 'check_violation';
    end if;
  end if;

  if v_instagram is null and v_goodreads is null and v_reado is null and v_storygraph is null
     and v_tiktok is null then
    delete from public.profile_handles h where h.profile_id = v_uid;
  else
    insert into public.profile_handles as h (profile_id, instagram, goodreads, reado, storygraph, tiktok)
    values (v_uid, v_instagram, v_goodreads, v_reado, v_storygraph, v_tiktok)
    on conflict (profile_id) do update
      set instagram = excluded.instagram, goodreads = excluded.goodreads, reado = excluded.reado,
          storygraph = excluded.storygraph, tiktok = excluded.tiktok, updated_at = now();
  end if;

  instagram := v_instagram;
  goodreads := v_goodreads;
  reado := v_reado;
  storygraph := v_storygraph;
  tiktok := v_tiktok;
  return next;
end;
$$;

comment on function public.set_handles(text, text, text, text, text) is
  'Stores (all blank: removes) the caller''s five external links and returns them as stored: Instagram, READO, '
  'StoryGraph and TikTok as the bare name (normalise_*), Goodreads as the link to her profile (trimmed, as given; '
  'goodreads_problem()). The last three default to null (not given). Raises not_signed_in, instagram_invalid, '
  'goodreads_too_long, goodreads_link_invalid, reado_invalid, storygraph_invalid, tiktok_invalid.';

revoke all on function public.set_handles(text, text, text, text, text) from public, anon;
grant execute on function public.set_handles(text, text, text, text, text) to authenticated;

drop function public.member_handles(uuid);

create function public.member_handles(p_id uuid)
returns table (instagram text, goodreads text, reado text, storygraph text, tiktok text)
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select h.instagram, h.goodreads, h.reado, h.storygraph, h.tiktok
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
  'The five external links (Instagram, Goodreads, READO, StoryGraph, TikTok) of member p_id: her own for the '
  'caller herself; another member''s only while the two are connected (an accepted connection) and see each '
  'other (no block either way, neither banned). No row otherwise, the same as no links.';

revoke all on function public.member_handles(uuid) from public, anon;
grant execute on function public.member_handles(uuid) to authenticated;

-- ------------------------------------------------------------ member_profile

-- As in 20270126120000_book_covers.sql, plus job (her Beruf) and birthday ('MM-DD': day and month, never the
-- year).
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
  hobby_other    text,
  top_screen_covers text[],
  job            text,
  birthday       text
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
         coalesce(public.screen_covers(p.top_screens), '{}'::text[]),
         p.job,
         to_char(p.birth_date, 'MM-DD')
    from public.profiles p
   where p.id = p_id
     and (p.id = auth.uid() or public.member_visible(p.id));
$$;

comment on function public.member_profile(uuid) is
  'What the profile sheet shows of one member: name, age (never the date), city, avatar_path (+ updated_at), '
  'weekend titles, genres (+ genre_other), top and hate books [{title, author, cover}] in order, bio, is_host (the '
  'Gastgeberin), and "Mehr über dich": sub_books [{title, author, cover}], top_screens (+ top_screen_covers: the poster '
  'path of each title in the same order, null for none), reading_language, drinks '
  '(+ drink_other), emojis, hobbies (+ hobby_other); empty lists and null when not given; job (her Beruf, null when '
  'not given) and birthday (''MM-DD'': day and month, never the year). A cover is a path in the '
  'public bucket `covers` or null. Never her external links (member_handles, connected only). No row when the '
  'caller may not see her (member_visible) — indistinguishable from no such member. No other accounts field, no phone.';

revoke all on function public.member_profile(uuid) from public, anon;
grant execute on function public.member_profile(uuid) to authenticated;

-- ------------------------------------------------------------- admin_member

-- As in 20270105120000_profile_more.sql, plus job and the three new links.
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
  'ends_on, is_active}], genres, books, bio, job; "Mehr über dich": sub_books, top_screens, reading_language, drinks '
  '(+ drink_other), emojis, hobbies (+ hobby_other), instagram, goodreads, reado, storygraph, tiktok; completed, '
  'missing keys), ban (banned, banned_at, banned_by + name, ban_reason), reports about her (all, open). Never her '
  'chats, never her phone. Raises admin_member_unavailable, admin_only.';

-- ------------------------------------------------------------------- export

-- As in 20270305120000_klipy_gifs.sql, plus her job and the three new links.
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
               'top_screen_covers', coalesce(to_jsonb(public.screen_covers(p.top_screens)), '[]'::jsonb),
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
                          'media', case when m.kind = 'media' then jsonb_build_object(
                                     'kind', m.media_kind, 'path', m.media_path, 'url', m.media_url,
                                     'width', m.media_width, 'height', m.media_height) end,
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
  'account (email, role, is_host, hidden, in_suggestions, consent, invite used), profile (her birth_date, job and the "Mehr über dich" fields included, top_screen_covers: the poster path of each top_screens title or null), books (top, hate, sub; with the path of each cover in covers), '
  'weekends, connections (with the other member''s name; a request of hers that was declined reads '
  'requested), conversations with all their messages (a number another member shared is left out; a picture as its '
  'kind, its path in chat-media (a GIF from KLIPY: its address there, "url") and its size, never the bytes), her reactions (the emoji and the message they are on: '
  'its conversation and time), her '
  'phone, her external links: Instagram, Goodreads, READO, StoryGraph, TikTok (handles), her blocks, notification settings, the devices she gets push notifications on (added, last '
  'confirmed, browser; never the address or keys). Never another member''s private data (no date of birth, '
  'no number), never reports. Raises not_signed_in.';
