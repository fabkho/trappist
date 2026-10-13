-- Auto-Buy-Autor:innen (test round 8, docs/plans/profile-fields-r8.md): the authors whose every book she buys
-- unseen, optional, up to ten, in her order. A shared one is a reason in matching, like a shared book.
--
--   public.autobuy_authors   one row per author: name as shown, ol_key (Open Library's key, "OL7825177A", null for
--                            a name typed as it is), top_work (the best-known work when she picked, the subtitle
--                            in the search). Her own rows by RLS, other members through member_profile(), written a
--                            list at a time through set_autobuy_authors() (no insert/update/delete grant), exactly
--                            as public.screens.
--   set_autobuy_authors()    replaces the list atomically; the same author twice (same key, or the same name in
--                            any word order: "Hoover, Colleen" = "Colleen Hoover") and more than ten are refused.
--
-- Matching (matching_side.autobuy [{k, a, name, ol}]): two entries are the same author when their key `k` is equal:
-- the folded name (the words in any order), where an Open Library key only joins spellings (all entries with one key
-- carry the name most of them have; two picked records of one author need not hold the same key). Counts only when both have a list (empty = unknown): weight 2.5, evidence
-- 0.6 + 0.4 × rarity per shared author, scaled like the long book lists, saturated 1 − e^(−1.4 e); the reason
-- {kind: autobuy, name} (the picked spelling, else one without a comma, else the viewer's) has strength 1.9 + 0.2 × rarity, at most two of the kind, and replaces the book-derived
-- `author` reason of the same author. Everything else about matching is as before.
--
-- member_profile(), admin_member() and export_my_data() are rebuilt from their latest definitions
-- (20270317120000_profile_fields_formats_pets_sub.sql) with the authors added.

-- ---------------------------------------------------------------- the table

create table public.autobuy_authors (
  id         uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles on delete cascade,
  position   smallint not null,
  name       text not null,
  ol_key     text,
  top_work   text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint autobuy_position_range check (position between 1 and 10),
  constraint autobuy_name_len check (char_length(name) between 1 and 120),
  constraint autobuy_ol_key_shape check (ol_key is null or ol_key ~ '^OL[0-9]{1,12}A$'),
  constraint autobuy_top_work_len check (top_work is null or char_length(top_work) between 1 and 200),
  constraint autobuy_one_per_slot unique (profile_id, position)
);

comment on table public.autobuy_authors is
  'A member''s Auto-Buy-Autor:innen (none to ten), in order: the name as shown, ol_key (Open Library''s author key, '
  'null for a name typed as it is) and top_work (the best-known work when she picked, the search''s subtitle). Read '
  'as her own through RLS, by others through member_profile(); replaced a list at a time through '
  'set_autobuy_authors(), never written directly. Matching compares the authors (matching_sides).';

create trigger autobuy_authors_touch_updated_at
  before update on public.autobuy_authors
  for each row execute function public.touch_updated_at();

alter table public.autobuy_authors enable row level security;
revoke all on public.autobuy_authors from public, anon, authenticated;
grant select on public.autobuy_authors to authenticated;

create policy autobuy_authors_select_own on public.autobuy_authors
  for select to authenticated using (profile_id = auth.uid());

-- ------------------------------------------------------ set_autobuy_authors

create or replace function public.set_autobuy_authors(p_items jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_names text[];
  v_keys text[];
begin
  if v_uid is null or not exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or exists (select 1 from jsonb_array_elements(p_items) e where jsonb_typeof(e) <> 'object') then
    raise exception 'autobuy_items_invalid' using errcode = 'check_violation';
  end if;
  if jsonb_array_length(p_items) > 10 then
    raise exception 'autobuy_too_many' using errcode = 'check_violation';
  end if;

  select array_agg(public.matching_author_key(btrim(coalesce(t.item ->> 'name', ''))) order by t.ord)
           filter (where public.matching_author_key(btrim(coalesce(t.item ->> 'name', ''))) is not null),
         array_agg(nullif(t.item ->> 'ol_key', '') order by t.ord) filter (where nullif(t.item ->> 'ol_key', '') is not null)
    into v_names, v_keys
    from jsonb_array_elements(p_items) with ordinality as t(item, ord);

  -- The same author twice: the same Open Library key, or the same name whatever its word order.
  if (select count(distinct k) from unnest(coalesce(v_names, '{}'::text[])) k) <> coalesce(cardinality(v_names), 0)
     or (select count(distinct k) from unnest(coalesce(v_keys, '{}'::text[])) k) <> coalesce(cardinality(v_keys), 0) then
    raise exception 'autobuy_duplicate' using errcode = 'check_violation';
  end if;

  delete from public.autobuy_authors where profile_id = v_uid;

  insert into public.autobuy_authors (profile_id, position, name, ol_key, top_work)
  select v_uid, t.ord::smallint, btrim(coalesce(t.item ->> 'name', '')),
         nullif(t.item ->> 'ol_key', ''), nullif(btrim(coalesce(t.item ->> 'top_work', '')), '')
    from jsonb_array_elements(p_items) with ordinality as t(item, ord);
end;
$$;

comment on function public.set_autobuy_authors(jsonb) is
  'Replaces the caller''s Auto-Buy-Autor:innen with p_items, a JSON array of up to ten {name, ol_key?, top_work?} in '
  'display order (ol_key: Open Library''s author key OL…A, top_work the best-known work). The same author twice '
  '(the same key, or the same name in any word order) raises autobuy_duplicate, more than ten autobuy_too_many, '
  'a blank name or one over 120 characters autobuy_name_len. Atomic: on any error the old list stays.';

revoke all on function public.set_autobuy_authors(jsonb) from public, anon;
grant execute on function public.set_autobuy_authors(jsonb) to authenticated;

-- ------------------------------------------------------------ member_profile

-- As in 20270317120000_profile_fields_formats_pets_sub.sql, plus her Auto-Buy-Autor:innen.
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
  screens        jsonb,
  reading_formats text[],
  pets           text[],
  sub_range      text,
  sub_count      integer,
  autobuy_authors jsonb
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
                     from public.screens s where s.profile_id = p.id), '[]'::jsonb),
         coalesce(p.reading_formats, '{}'::text[]),
         coalesce(p.pets, '{}'::text[]),
         p.sub_range,
         p.sub_count,
         coalesce((select jsonb_agg(jsonb_build_object('name', x.name, 'ol_key', x.ol_key, 'top_work', x.top_work)
                                    order by x.position)
                     from public.autobuy_authors x where x.profile_id = p.id), '[]'::jsonb)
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
  '(+ drink_other), emojis, hobbies (+ hobby_other), reading_formats, pets, sub_range and sub_count (her Lese-Format, Haustiere, SuB-Höhe) and autobuy_authors [{name, ol_key, top_work}] (her Auto-Buy-Autor:innen in order); empty lists and null when not given; job (her Beruf, null when '
  'not given) and birthday (''MM-DD'': day and month, never the year). A cover is a path in the '
  'public bucket `covers` or null. Never her external links (member_handles, connected only). No row when the '
  'caller may not see her (member_visible) — indistinguishable from no such member. No other accounts field, no phone.';

revoke all on function public.member_profile(uuid) from public, anon;
grant execute on function public.member_profile(uuid) to authenticated;

-- ------------------------------------------------------------ admin_member

-- As in 20270317120000_profile_fields_formats_pets_sub.sql, plus her Auto-Buy-Autor:innen.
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
           'autobuy_authors', coalesce((select jsonb_agg(jsonb_build_object('name', x.name, 'ol_key', x.ol_key, 'top_work', x.top_work)
                                                         order by x.position)
                                          from public.autobuy_authors x where x.profile_id = a.id), '[]'::jsonb))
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
  '(+ drink_other), emojis, hobbies (+ hobby_other), reading_formats, pets, sub_range, sub_count, autobuy_authors, instagram, goodreads, reado, tiktok, fable, bookie; completed, '
  'missing keys), ban (banned, banned_at, banned_by + name, ban_reason), reports about her (all, open). Never her '
  'chats, never her phone. Raises admin_member_unavailable, admin_only.';

-- ------------------------------------------------------------ export

-- As in 20270317120000_profile_fields_formats_pets_sub.sql, plus her Auto-Buy-Autor:innen.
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
               'reading_formats', coalesce(to_jsonb(p.reading_formats), '[]'::jsonb),
               'pets', coalesce(to_jsonb(p.pets), '[]'::jsonb),
               'sub_range', p.sub_range, 'sub_count', p.sub_count,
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

    'autobuy_authors', coalesce((
      select jsonb_agg(jsonb_build_object(
               'position', x.position, 'name', x.name, 'ol_key', x.ol_key, 'top_work', x.top_work,
               'created_at', x.created_at, 'updated_at', x.updated_at)
             order by x.position)
        from public.autobuy_authors x
       where x.profile_id = v_uid), '[]'::jsonb),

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
  'account (email, role, is_host, hidden, in_suggestions, consent, invite used), profile (her birth_date, job and the "Mehr über dich" fields included, among them Lese-Format, Haustiere and SuB-Höhe, top_screen_covers: the poster path of each top_screens title or null), books (top, hate, sub; with the path of each cover in covers), autobuy_authors (Auto-Buy-Autor:innen: name, Open Library key, best-known work), screens (Serien & Filme: title, TMDB kind and id, year, the path of the poster in covers), '
  'weekends (with the number she knows each by — her own export keeps the title too), connections (with the other member''s name; a request of hers that was declined reads '
  'requested), conversations with all their messages (a number another member shared is left out; a picture as its '
  'kind, its path in chat-media (a GIF from KLIPY: its address there, "url") and its size; a voice message its path, length in ms and waveform, never the audio), her reactions (the emoji and the message they are on: '
  'its conversation and time), her '
  'phone, her external links: Instagram, Goodreads, READO, TikTok, Fable, Bookie (handles), her blocks, notification settings, the devices she gets push notifications on (added, last '
  'confirmed, browser; never the address or keys). Never another member''s private data (no date of birth, '
  'no number), never reports. Raises not_signed_in.';

-- ------------------------------------------------------------------ matching

-- A side carries the authors: [{k, a, name, ol}], k the key two entries share when they are one author, a the name key,
-- ol whether the entry was picked from the search (it carries an Open Library key).
alter type public.matching_side add attribute autobuy jsonb;

-- As in 20270312120000_screens_tmdb.sql, plus the authors.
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
      from public.screens s),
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
                     from ab b where b.profile_id = p.id), '[]')
    from public.profiles p
    join public.accounts a on a.id = p.id
   where p.completed_at is not null
     and a.banned_at is null
     and not a.hidden;
$$;

-- How many members have each genre, hobby, Top-3 title, weekend and auto-buy author (rarity).
create or replace function public.matching_df(p_sides public.matching_side[])
returns jsonb
language sql
immutable
set search_path = public, pg_catalog
as $$
  select coalesce(jsonb_object_agg(k, n), '{}')
    from (
      select k, count(distinct id) as n
        from (
          select s.id, 'g:' || g as k from unnest(p_sides) s, unnest(s.genres) g
          union all
          select s.id, 'h:' || h from unnest(p_sides) s, unnest(s.hobbies) h
          union all
          select s.id, 'b:' || (b ->> 'k') from unnest(p_sides) s, jsonb_array_elements(s.top) b
          union all
          select s.id, 'w:' || (w ->> 'id') from unnest(p_sides) s, jsonb_array_elements(s.weekends) w
          union all
          select s.id, 'a:' || (a ->> 'k') from unnest(p_sides) s, jsonb_array_elements(coalesce(s.autobuy, '[]')) a
        ) t
       group by k
    ) c;
$$;

-- As in 20270309130000_matching_volumes.sql, plus the auto-buy authors (a field of their own; the book-derived author reason leaves out an
-- author they share here).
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
    select array_agg(x ->> 'volume' order by (x ->> 'volume')::integer), count(*) into v_shared, v_n
      from jsonb_array_elements(me.weekends) with ordinality m(x, i)
     where exists (select 1 from jsonb_array_elements(o.weekends) y where y ->> 'id' = x ->> 'id');
    v_sum_ws := v_sum_ws + 3 * case when v_n = 0 then 0 when v_n = 1 then 0.8 else 1 end;
    v_sum_w := v_sum_w + 3;
    if v_n > 0 then
      v_said := v_said || jsonb_build_object('s', least(2.2, 1.6 + 0.3 * v_n),
                  'r', jsonb_build_object('kind', 'weekend', 'volumes', to_jsonb(v_shared::integer[])));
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
  -- (docs/plans/profile-fields-r8.md, "Matching"). Counts only when both have a list.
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

  -- Distance (the city is required): e^(−km/150). Same city, or under 60 km
  -- in steps of 5 km (the pins are jittered ~2 km; never finer than that).
  if me.lat is not null and o.lat is not null then
    v_km := 2 * 6371 * asin(sqrt(
              power(sin(radians(o.lat - me.lat) / 2), 2)
              + cos(radians(me.lat)) * cos(radians(o.lat)) * power(sin(radians(o.lng - me.lng) / 2), 2)));
    v_sum_ws := v_sum_ws + 1.5 * exp(-v_km / 150);
    v_sum_w := v_sum_w + 1.5;
    if public.matching_fold(me.city) <> '' and public.matching_fold(me.city) = public.matching_fold(o.city) then
      v_said := v_said || jsonb_build_object('s', 0.9, 'r', jsonb_build_object('kind', 'city', 'city', me.city));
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
