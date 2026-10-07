-- Covers stored with the book (decision.md, "Follow-ups outside the design").
--
-- The prototype looked covers up in the browser on every view. Production
-- keeps them with the book instead:
--
--   books.cover           the path of OUR copy of the cover in the public bucket `covers`
--                         (books/<hash>.jpg), never the URL of Apple or Open Library
--   screen_posters        one row per series or film title, shared by everybody who
--                         names it: its poster's path (screens/<hash>.jpg), or null for
--                         "looked up, nothing found" (asked again after a week)
--   profiles.top_screens  stays a text array; the posters are read next to it, by title
--                         (screen_covers(), member_profile.top_screen_covers)
--
-- Why our own copy and a path, not a hot-linked URL: a member's profile page
-- would otherwise make every viewer's phone (and so the viewer's IP) talk to
-- Apple's CDN or the Internet Archive, the very thing the book search was
-- built to avoid; those URLs also change and disappear. The Edge Function
-- `books` fetches the picked cover once, from our server, and writes it to
-- the bucket under a name made of a hash of where it came from, so two
-- members who pick the same book share one file. The bucket is public like
-- avatars (an <img> and the service worker can use the URL without signing
-- every request; it cannot be listed), and that leaks nothing: the name says
-- which cover art it is, never which member has it, and cover art is public.
-- Only the service role writes to it (no storage policy for members).
--
-- A series' poster is shared the same way; the shared table holds only a
-- title and a path, no member (so nothing to delete with an account).

-- ---------------------------------------------------------------- bucket

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('covers', 'covers', true, 512 * 1024, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ------------------------------------------------------------ books.cover

alter table public.books
  add column cover text;

alter table public.books
  add constraint books_cover_path check (cover is null or cover ~ '^books/[0-9a-f]{32}\.(jpg|png|webp)$');

comment on column public.books.cover is
  'The path of our copy of the book''s cover in the public bucket `covers` (books/<32 hex>.jpg|png|webp), '
  'stored by the Edge Function `books` when the member picks a suggestion (or by its backfill). Null: none, '
  'the app draws a cloth. RLS and grants are the row''s.';

-- ---------------------------------------------------------- screen posters

-- Equal for titles that differ in case or spacing only.
create or replace function public.screen_key(p_title text)
returns text
language sql
immutable
set search_path = public, pg_catalog
as $$
  select lower(regexp_replace(btrim(p_title), '\s+', ' ', 'g'));
$$;

comment on function public.screen_key(text) is
  'The key a series or film title is remembered under: trimmed, spaces folded, lower case.';

revoke all on function public.screen_key(text) from public, anon;
grant execute on function public.screen_key(text) to authenticated, service_role;

create table public.screen_posters (
  title_key  text primary key,
  cover      text,
  checked_at timestamptz not null default now(),
  constraint screen_posters_key_len check (char_length(title_key) between 1 and 120),
  constraint screen_posters_cover_path check (cover is null or cover ~ '^screens/[0-9a-f]{32}\.(jpg|png|webp)$')
);

comment on table public.screen_posters is
  'The poster of a series or film by its screen_key, shared by every member who names it. cover is a path in the '
  'bucket `covers`, or null: looked up, nothing found (asked again a week after checked_at). Written by the Edge '
  'Function `books` as the service role only; members read it through screen_covers() and member_profile.';

alter table public.screen_posters enable row level security;
-- No policy and no grant: members get at it through the definer functions below.
revoke all on public.screen_posters from anon, authenticated;

-- The posters of titles, in the order given, null where there is none (yet).
create or replace function public.screen_covers(p_titles text[])
returns text[]
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select coalesce(array_agg(sp.cover order by t.ord), '{}'::text[])
    from unnest(p_titles) with ordinality as t(title, ord)
    left join public.screen_posters sp on sp.title_key = public.screen_key(t.title)
   where auth.uid() is not null;
$$;

comment on function public.screen_covers(text[]) is
  'The poster path (bucket `covers`) of each title, in order; null for a title without one. Empty for a visitor.';

revoke all on function public.screen_covers(text[]) from public, anon;
grant execute on function public.screen_covers(text[]) to authenticated;

-- ------------------------------------------------------ for the function

-- Everything below is the Edge Function's alone (service role): the app has no
-- business writing a cover and must not find one it can call.

-- Of these titles, the ones nobody has looked a poster up for (or looked in vain over a week ago).
create or replace function public.screens_to_look_up(p_titles text[])
returns text[]
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select coalesce(array_agg(t.title order by t.ord), '{}'::text[])
    from unnest(p_titles) with ordinality as t(title, ord)
   where char_length(btrim(t.title)) between 1 and 120
     and not exists (select 1 from public.screen_posters sp
                      where sp.title_key = public.screen_key(t.title)
                        and (sp.cover is not null or sp.checked_at > now() - interval '7 days'));
$$;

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
$$;

-- Gives every one of her books with this title and author that has no cover this one.
create or replace function public.attach_book_cover(p_title text, p_author text, p_cover text)
returns integer
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_count integer;
begin
  update public.books
     set cover = p_cover
   where cover is null
     and title = btrim(p_title)
     and author is not distinct from nullif(btrim(p_author), '');
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- What the backfill still has to do: books without a cover (one entry per title and author; p_offset skips
-- the ones an earlier round could not find) and screen titles without a poster, at most p_limit of each.
create or replace function public.covers_todo(p_limit integer, p_offset integer default 0)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select jsonb_build_object(
    'books', coalesce((
      select jsonb_agg(jsonb_build_object('title', d.title, 'author', d.author) order by d.title, d.author)
        from (select distinct b.title, b.author
                from public.books b
               where b.cover is null
               order by b.title, b.author
               limit greatest(p_limit, 0) offset greatest(p_offset, 0)) d), '[]'::jsonb),
    'books_total', (select count(*) from (select distinct b.title, b.author from public.books b where b.cover is null) d),
    'screens', coalesce((
      select jsonb_agg(x.title order by x.title)
        from (select s.title
                from (select distinct on (public.screen_key(u.title)) u.title
                        from public.profiles p
                        cross join lateral unnest(p.top_screens) as u(title)
                       order by public.screen_key(u.title)) s
               where cardinality(public.screens_to_look_up(array[s.title])) > 0
               order by s.title
               limit greatest(p_limit, 0)) x), '[]'::jsonb));
$$;

revoke all on function public.screens_to_look_up(text[]) from public, anon, authenticated;
revoke all on function public.store_screen_poster(text, text) from public, anon, authenticated;
revoke all on function public.attach_book_cover(text, text, text) from public, anon, authenticated;
revoke all on function public.covers_todo(integer, integer) from public, anon, authenticated;
grant execute on function public.screens_to_look_up(text[]) to service_role;
grant execute on function public.store_screen_poster(text, text) to service_role;
grant execute on function public.attach_book_cover(text, text, text) to service_role;
grant execute on function public.covers_todo(integer, integer) to service_role;

comment on function public.screens_to_look_up(text[]) is 'Service role: of these titles, those without a poster that were not looked up in vain this week.';
comment on function public.store_screen_poster(text, text) is 'Service role: remembers a title''s poster path (null: looked up, none found; a path already known is kept).';
comment on function public.attach_book_cover(text, text, text) is 'Service role: the cover for every book of this title and author that has none; how many.';
comment on function public.covers_todo(integer, integer) is 'Service role: {books: [{title, author}] (from p_offset), books_total, screens: [title]} still without a cover or poster, at most p_limit of each.';

-- ------------------------------------------------------------- set_books

-- As in 20270105120000_profile_more.sql, plus the cover: an item may carry
-- `cover` (the path the function `books` answered after storing the picked
-- suggestion's cover). An item without one keeps the cover its member already
-- has for the same title and author, so saving a list again, reordered or
-- with one book changed, never loses the others' covers.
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
  if jsonb_array_length(p_items) > 3 then
    raise exception 'books_too_many' using errcode = 'check_violation';
  end if;

  if p_kind = 'top' and jsonb_array_length(p_items) = 0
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
  'Replaces the caller''s list of one kind (top|hate|sub) with p_items, a JSON array of up to three '
  '{title, author?, cover?} in display order (cover: a path in the bucket `covers`; without one the cover she '
  'already has for that title and author stays). Atomic: on any error the old list stays.';

-- ---------------------------------------------------------- member_profile

-- As in 20270105120000_profile_more.sql, plus each book's cover (a path in
-- `covers`, or null) and the posters of top_screens, one per title in the same
-- order (null where there is none).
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
  top_screen_covers text[]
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
         coalesce(public.screen_covers(p.top_screens), '{}'::text[])
    from public.profiles p
   where p.id = p_id
     and (p.id = auth.uid() or public.member_visible(p.id));
$$;

comment on function public.member_profile(uuid) is
  'What the profile sheet shows of one member: name, age (never the date), city, avatar_path (+ updated_at), '
  'weekend titles, genres (+ genre_other), top and hate books [{title, author, cover}] in order, bio, is_host (the '
  'Gastgeberin), and "Mehr über dich": sub_books [{title, author, cover}], top_screens (+ top_screen_covers: the poster '
  'path of each title in the same order, null for none), reading_language, drinks '
  '(+ drink_other), emojis, hobbies (+ hobby_other); empty lists and null when not given. A cover is a path in the '
  'public bucket `covers` or null. Never her Instagram '
  'or Goodreads/READO (member_handles, connected only). No row when the caller may not see her (member_visible) — indistinguishable from no such '
  'member. No other accounts field, no phone.';

revoke all on function public.member_profile(uuid) from public, anon;
grant execute on function public.member_profile(uuid) to authenticated;

-- ------------------------------------------------------------------ export

-- As in 20270112120000_chat_media.sql, plus each book's cover path and the
-- posters of her top_screens.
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
                                     'kind', m.media_kind, 'path', m.media_path,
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
  'account (email, role, is_host, hidden, consent, invite used), profile (her birth_date and the "Mehr über dich" fields included, top_screen_covers: the poster path of each top_screens title or null), books (top, hate, sub; with the path of each cover in covers), '
  'weekends, connections (with the other member''s name; a request of hers that was declined reads '
  'requested), conversations with all their messages (a number another member shared is left out; a picture as its '
  'kind, its path in chat-media and its size, never the bytes), her '
  'phone, her Instagram and Goodreads/READO (handles), her blocks, notification settings, the devices she gets push notifications on (added, last '
  'confirmed, browser; never the address or keys). Never another member''s private data (no date of birth, '
  'no number), never reports. Raises not_signed_in.';
