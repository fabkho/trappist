-- Every weekend is a Volume (SPEC.md §4.2/§4.6, owner's round r5): the members know a weekend by its
-- number — „Volume 3“ — and never by its title, which stays with the Orga.
--
--  1. weekends.volume: the number, filled once by starts_on (the earliest weekend is Volume 1, ties by
--     created_at), unique, not null, 1 or more. A weekend that is added without one gets the next free
--     number (the highest so far + 1) from a BEFORE INSERT trigger, so raw inserts (the seed, the tests)
--     keep working and the app does not have to send one.
--  2. admin_save_weekend(): a new parameter p_volume (null: the trigger's default), with a clear German
--     refusal when the number is already taken; admin_weekends() returns it.
--  3. member_profile() returns weekend_volumes (ascending) instead of weekend_titles: the sheet shows
--     numbers. admin_member() and export_my_data() carry the volume as well (the Orga keeps the title).
--
-- The copy that says "Wochenenden" to members becomes "Volumes" in the same round; this migration only
-- makes the number available.

-- ------------------------------------------------------------------ the column

alter table public.weekends add column volume integer;

-- Filled once, in the order the weekends happened: the earliest is Volume 1.
with ordered as (
  select id, row_number() over (order by starts_on, created_at, id) as n
    from public.weekends
)
update public.weekends w
   set volume = o.n
  from ordered o
 where o.id = w.id;

alter table public.weekends alter column volume set not null;
alter table public.weekends add constraint weekends_volume_positive check (volume > 0);
alter table public.weekends add constraint weekends_volume_unique unique (volume);

comment on column public.weekends.volume is
  'The weekend''s number as the members know it („Volume 3“), unique and 1 or more. Filled once by '
  'starts_on and changeable by the Orga; never shown as a title to members.';

-- A new weekend without one gets the next free number. The advisory lock keeps two inserts at the same
-- moment from reading the same maximum (weekends are written by one Orga at a time anyway).
create or replace function public.weekends_volume_next()
returns trigger
language plpgsql
as $$
begin
  if new.volume is null then
    perform pg_advisory_xact_lock(hashtext('public.weekends.volume'));
    select coalesce(max(w.volume), 0) + 1 into new.volume from public.weekends w;
  end if;
  return new;
end;
$$;

comment on function public.weekends_volume_next() is
  'BEFORE INSERT on weekends: a row without a volume gets the next free number (the highest so far + 1).';

create trigger weekends_volume_next
  before insert on public.weekends
  for each row execute function public.weekends_volume_next();

-- ------------------------------------------------------------- the Orga's calls

-- Its return type grows by `volume`, so it is replaced rather than changed.
drop function public.admin_weekends();

create or replace function public.admin_weekends()
returns table (
  id         uuid,
  title      text,
  starts_on  date,
  ends_on    date,
  location   text,
  volume     integer,
  is_active  boolean,
  state      text,
  attendees  integer
)
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_today date := (now() at time zone 'Europe/Berlin')::date;
begin
  perform public.require_admin();
  return query
    select w.id, w.title, w.starts_on, w.ends_on, w.location, w.volume, w.is_active, s.state,
           (select count(*)::int from public.profile_weekends pw
             where pw.weekend_id = w.id and not public.is_banned(pw.profile_id))
      from public.weekends w
      cross join lateral (
        select case when not w.is_active then 'retired'
                    when w.ends_on >= v_today then 'upcoming'
                    else 'past' end as state) s
     order by case s.state when 'upcoming' then 0 when 'past' then 1 else 2 end,
              case when s.state = 'upcoming' then w.starts_on end asc,
              w.starts_on desc, w.title;
end;
$$;

comment on function public.admin_weekends() is
  'Every weekend for the organizer: upcoming (soonest first; active and not over), past (newest first), '
  'retired (is_active false), each with its volume (the number members know it by), its state and attendees '
  '(linked members who are not banned). '
  'Raises admin_only.';

revoke all on function public.admin_weekends() from public, anon;
grant execute on function public.admin_weekends() to authenticated;

-- The old signature (without p_volume) goes: two overloads would make every call with six arguments
-- ambiguous.
drop function public.admin_save_weekend(uuid, text, date, date, text, boolean);

create or replace function public.admin_save_weekend(
  p_id uuid,
  p_title text,
  p_starts_on date,
  p_ends_on date,
  p_location text,
  p_is_active boolean default true,
  p_volume integer default null)
returns uuid
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_old public.weekends;
  v_id uuid;
  v_volume integer;
  v_title text := btrim(coalesce(p_title, ''));
  v_location text := btrim(coalesce(p_location, ''));
begin
  perform public.require_admin();
  if char_length(v_title) not between 2 and 80 then
    raise exception 'admin_weekend_title_invalid' using errcode = 'check_violation';
  end if;
  if char_length(v_location) not between 2 and 80 then
    raise exception 'admin_weekend_location_invalid' using errcode = 'check_violation';
  end if;
  if p_starts_on is null or p_ends_on is null or p_ends_on < p_starts_on then
    raise exception 'admin_weekend_dates_invalid' using errcode = 'check_violation';
  end if;
  if p_volume is not null and p_volume < 1 then
    raise exception 'admin_weekend_volume_invalid' using errcode = 'check_violation';
  end if;
  -- The volume is the weekend's public number and unique: a second weekend with it is a clear refusal,
  -- not a constraint violation (the unique index is the backstop under a race).
  if p_volume is not null then
    if exists (select 1 from public.weekends w
                where w.volume = p_volume and (p_id is null or w.id <> p_id)) then
      raise exception 'admin_weekend_volume_taken' using errcode = 'unique_violation';
    end if;
  end if;

  if p_id is null then
    -- Without a volume the trigger gives the next one (the highest so far + 1).
    insert into public.weekends (title, starts_on, ends_on, location, is_active, volume)
    values (v_title, p_starts_on, p_ends_on, v_location, coalesce(p_is_active, true), p_volume)
    returning id, volume into v_id, v_volume;
    perform public.admin_log_write('weekend_created', v_id, v_title,
      jsonb_build_object('starts_on', p_starts_on, 'ends_on', p_ends_on,
                         'is_active', coalesce(p_is_active, true), 'volume', v_volume));
    return v_id;
  end if;

  select * into v_old from public.weekends where id = p_id for update;
  if not found then
    raise exception 'admin_weekend_unavailable' using errcode = 'no_data_found';
  end if;

  update public.weekends
     set title = v_title, starts_on = p_starts_on, ends_on = p_ends_on, location = v_location,
         is_active = coalesce(p_is_active, v_old.is_active),
         volume = coalesce(p_volume, v_old.volume)
   where id = p_id
   returning volume into v_volume;

  perform public.admin_log_write(
    case when v_old.is_active and not coalesce(p_is_active, v_old.is_active) then 'weekend_retired'
         when not v_old.is_active and coalesce(p_is_active, v_old.is_active) then 'weekend_restored'
         else 'weekend_updated' end,
    p_id, v_title,
    jsonb_build_object('starts_on', p_starts_on, 'ends_on', p_ends_on,
                       'is_active', coalesce(p_is_active, v_old.is_active), 'volume', v_volume));
  return p_id;
end;
$$;

comment on function public.admin_save_weekend(uuid, text, date, date, text, boolean, integer) is
  'Creates a weekend (p_id null) or changes one, and returns its id. Title and location trimmed, 2–80 '
  'characters; ends_on not before starts_on; p_volume its number (1 or more), null keeps the old one and, for a new '
  'weekend, takes the next free one (the highest so far + 1). Retiring (is_active false) hides it from the wizard '
  'and keeps every member''s link. Logged. Raises admin_weekend_title_invalid, admin_weekend_location_invalid, '
  'admin_weekend_dates_invalid, admin_weekend_volume_invalid, admin_weekend_volume_taken, '
  'admin_weekend_unavailable, admin_only.';

revoke all on function public.admin_save_weekend(uuid, text, date, date, text, boolean, integer) from public, anon;
grant execute on function public.admin_save_weekend(uuid, text, date, date, text, boolean, integer) to authenticated;


-- --------------------------------------------------------- what members see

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
  birthday       text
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
         coalesce(public.screen_covers(p.top_screens), '{}'::text[]),
         p.job,
         to_char(p.birth_date, 'MM-DD')
    from public.profiles p
   where p.id = p_id
     and (p.id = auth.uid() or public.member_visible(p.id));
$$;

comment on function public.member_profile(uuid) is
  'What the profile sheet shows of one member: name, age (never the date), city, avatar_path (+ updated_at), '
  'the volumes she was at (their numbers, ascending; the weekend titles stay with the Orga), genres (+ genre_other), top and hate books [{title, author, cover}] in order, bio, is_host (the '
  'Gastgeberin), and "Mehr über dich": sub_books [{title, author, cover}], top_screens (+ top_screen_covers: the poster '
  'path of each title in the same order, null for none), reading_language, drinks '
  '(+ drink_other), emojis, hobbies (+ hobby_other); empty lists and null when not given; job (her Beruf, null when '
  'not given) and birthday (''MM-DD'': day and month, never the year). A cover is a path in the '
  'public bucket `covers` or null. Never her external links (member_handles, connected only). No row when the '
  'caller may not see her (member_visible) — indistinguishable from no such member. No other accounts field, no phone.';

revoke all on function public.member_profile(uuid) from public, anon;
grant execute on function public.member_profile(uuid) to authenticated;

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
  'ends_on, is_active, volume}], genres, books, bio, job; "Mehr über dich": sub_books, top_screens, reading_language, drinks '
  '(+ drink_other), emojis, hobbies (+ hobby_other), instagram, goodreads, reado, storygraph, tiktok; completed, '
  'missing keys), ban (banned, banned_at, banned_by + name, ban_reason), reports about her (all, open). Never her '
  'chats, never her phone. Raises admin_member_unavailable, admin_only.';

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
  'weekends (with the number she knows each by — her own export keeps the title too), connections (with the other member''s name; a request of hers that was declined reads '
  'requested), conversations with all their messages (a number another member shared is left out; a picture as its '
  'kind, its path in chat-media (a GIF from KLIPY: its address there, "url") and its size, never the bytes), her reactions (the emoji and the message they are on: '
  'its conversation and time), her '
  'phone, her external links: Instagram, Goodreads, READO, StoryGraph, TikTok (handles), her blocks, notification settings, the devices she gets push notifications on (added, last '
  'confirmed, browser; never the address or keys). Never another member''s private data (no date of birth, '
  'no number), never reports. Raises not_signed_in.';