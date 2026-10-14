-- A weekend has a number, or a free title (owner, 2026-10-14): every weekend used to be a Volume
-- („Volume 3“, owner's round r5, 2026-10-13) — the London weekend is none, has no number and must read
-- „Weekend London“ everywhere.
--
--  1. weekends.volume becomes nullable and weekends.title stops being derived when the Orga gives a
--     title of her own: a weekend reads its title if it has one, else „Volume N“. Both halves of that
--     rule live in public.weekend_name(). A stored row always has a name (weekends_volume_or_title).
--  2. weekends_volume_next() still hands a weekend without a number the next free one and still writes
--     the derived title for it, and a blank title ('' — what the older shapes write) is no title. A row
--     that carries a title AND a number is not refused either: the number names it, as before.
--  3. admin_save_weekend() gains p_title beside p_volume. The Orga's form gives exactly one of the two;
--     the database keeps accepting both, so nothing that writes a weekend today has to change.
--  4. The suggested invite code comes from the name: VOLUME3 as before, for a weekend with a title of
--     its own from that title, upper-cased and transliterated („Weekend London“ → WEEKENDLONDON), still
--     editable and unique. public.weekend_code_base() is that rule for the database.
--  5. Everything that said „Volume N“ still says it; a weekend with a title says the title:
--     member_profile() hands the weekends themselves over beside their numbers
--     ([{id, title, volume, starts_on}] in the new `weekends` column), the Orga's member sheet gets the
--     names beside the numbers, and a matching reason carries `names` beside its `volumes`.
--
-- Rebuilt from the current definition on main, so everything #263 (feed polls) changed in
-- export_my_data() stays intact.

-- ------------------------------------------------------------------ the two halves of one name

alter table public.weekends alter column volume drop not null;
alter table public.weekends alter column title drop not null;

-- The constraints of the first shape (the exclusive OR of the first run of this migration, the
-- 80-character title rule of the base schema) go first: the rows below need them out of the way.
alter table public.weekends drop constraint if exists weekends_volume_or_title;
alter table public.weekends drop constraint if exists weekends_title_len;

-- ------------------------------------------------------------- the next free number

create or replace function public.weekends_volume_next()
returns trigger
language plpgsql
as $$
begin
  -- A blank title is no title: the older shapes write '' (tests/support/stack.ts, the seed's rows
  -- before r5). It must not count as a name of its own.
  if new.title is not null and btrim(new.title) = '' then
    new.title := null;
  end if;

  if tg_op = 'UPDATE' and new.volume is null and old.volume is not null
     and new.title is not distinct from old.title then
    -- The number was cleared without a title of its own naming the weekend: it keeps its number.
    new.volume := old.volume;
  end if;

  if new.volume is not null then
    -- A number names the weekend and the title follows it, exactly as it always has — a row that
    -- carries both is not refused, the number wins (the seed, a fixture, a hand-written insert).
    new.title := 'Volume ' || new.volume;
  elsif new.title is null then
    -- Neither: a Volume, as every weekend used to be. The advisory lock keeps two inserts at the same
    -- moment from reading the same maximum (weekends are written by one Orga at a time anyway).
    perform pg_advisory_xact_lock(hashtext('public.weekends.volume'));
    select coalesce(max(w.volume), 0) + 1 into new.volume from public.weekends w;
    new.title := 'Volume ' || new.volume;
  else
    -- A title of its own: the weekend is no Volume and keeps no number.
    new.title := btrim(new.title);
  end if;
  return new;
end;
$$;

comment on function public.weekends_volume_next() is
  'BEFORE INSERT/UPDATE OF volume, title on weekends: a blank title is no title; a number names the '
  'weekend and derives „Volume N“ into the title; without a number and without a title it takes the '
  'next free number (the highest so far + 1); a title alone names it and leaves the row without a '
  'number; a change that clears the number without giving a title keeps the number.';

drop trigger if exists weekends_volume_next on public.weekends;
create trigger weekends_volume_next
  before insert or update of volume, title on public.weekends
  for each row execute function public.weekends_volume_next();

-- ------------------------------------------------------------- how a weekend reads

create or replace function public.weekend_name(p_title text, p_volume integer)
returns text
language sql
immutable
as $$
  select coalesce(nullif(btrim(coalesce(p_title, '')), ''), 'Volume ' || p_volume);
$$;

comment on function public.weekend_name(text, integer) is
  'How a weekend reads, the one rule: its own title when it has one, else „Volume N“ from its number. '
  'Immutable, so matching_compare() and the index-free sorts may call it.';

create or replace function public.weekend_code_base(p_title text, p_volume integer)
returns text
language plpgsql
immutable
as $$
declare
  v_base text;
begin
  -- A number names it: VOLUME<n>, as it always did.
  if p_volume is not null then
    return 'VOLUME' || p_volume;
  end if;
  if p_title is null then
    return 'WEEKEND';
  end if;
  -- Umlauts transliterated before upper-casing (ä → AE), so „Wälder“ reads WAELDER and not WLDER;
  -- everything that is not A–Z or 0–9 goes.
  v_base := regexp_replace(
              upper(replace(replace(replace(replace(replace(replace(replace(replace(
                btrim(p_title),
                'ä', 'AE'), 'Ä', 'AE'), 'ö', 'OE'), 'Ö', 'OE'), 'ü', 'UE'), 'Ü', 'UE'), 'ß', 'SS'), 'ẞ', 'SS')),
              '[^A-Z0-9]', '', 'g');
  -- A code is 4–32 characters of A–Z, 0–9 and "-" (admin_create_invite): keep room for the "-2" a
  -- taken one gets, and fall back for a title that is too short to read as a code („Es“ → WEEKEND).
  if char_length(v_base) < 3 then
    return 'WEEKEND';
  end if;
  return left(v_base, 27);
end;
$$;

comment on function public.weekend_code_base(text, integer) is
  'The default invite code for a weekend: VOLUME<n> for a Volume, else the title upper-cased with its '
  'umlauts transliterated and every non-alphanumeric dropped („Weekend London“ → WEEKENDLONDON), at '
  'most 27 characters (room for the „-2“ of a taken code) and WEEKEND when too little is left.';

-- ------------------------------------------------------------- the two halves, stored

-- The older rows carry the derived title and no free one; the first run of this migration nulled it,
-- so it comes back for every Volume.
update public.weekends set title = 'Volume ' || volume
 where volume is not null and (title is null or btrim(title) = '');

-- A stored row always has a name.
alter table public.weekends add constraint weekends_volume_or_title
  check (volume is not null or title is not null);
alter table public.weekends add constraint weekends_title_len
  check (title is null or char_length(btrim(title)) between 2 and 80);

comment on column public.weekends.volume is
  'The number the members know a Volume by („Volume 3“), unique and 1 or more, or null for a weekend '
  'with a title of its own.';

comment on column public.weekends.title is
  'How the weekend is named: „Volume N“ derived from the number, or the Orga''s own title (2–80 '
  'characters, the form allows 40) for a weekend without one. Never empty.';

-- ------------------------------------------------------------------ the Orga's form

-- The old shape took the number only; the new one takes a number or a title. A caller that keeps
-- sending p_volume alone still works: p_title has a default.
drop function if exists public.admin_save_weekend(uuid, date, date, text, boolean, integer);

create or replace function public.admin_save_weekend(
  p_id uuid,
  p_starts_on date,
  p_ends_on date,
  p_location text,
  p_is_active boolean default true,
  p_volume integer default null,
  p_title text default null)
returns uuid
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_old public.weekends;
  v_id uuid;
  v_name text;
  v_title text := nullif(btrim(coalesce(p_title, '')), '');
  v_volume integer;
  v_location text := btrim(coalesce(p_location, ''));
begin
  perform public.require_admin();
  if char_length(v_location) not between 2 and 80 then
    raise exception 'admin_weekend_location_invalid' using errcode = 'check_violation';
  end if;
  if p_starts_on is null or p_ends_on is null or p_ends_on < p_starts_on then
    raise exception 'admin_weekend_dates_invalid' using errcode = 'check_violation';
  end if;
  -- The form gives one name, not two.
  if p_volume is not null and v_title is not null then
    raise exception 'admin_weekend_volume_or_title' using errcode = 'check_violation';
  end if;
  if p_volume is not null and p_volume < 1 then
    raise exception 'admin_weekend_volume_invalid' using errcode = 'check_violation';
  end if;
  if v_title is not null and char_length(v_title) not between 2 and 40 then
    raise exception 'admin_weekend_title_invalid' using errcode = 'check_violation';
  end if;
  if p_volume is not null then
    if exists (select 1 from public.weekends w
                where w.volume = p_volume and (p_id is null or w.id <> p_id)) then
      raise exception 'admin_weekend_volume_taken' using errcode = 'unique_violation';
    end if;
  end if;

  if p_id is null then
    -- Neither given: a Volume, and the trigger hands out the next free number.
    insert into public.weekends (title, starts_on, ends_on, location, is_active, volume)
    values (v_title, p_starts_on, p_ends_on, v_location, coalesce(p_is_active, true), p_volume)
    returning id, volume, public.weekend_name(title, volume) into v_id, v_volume, v_name;
    perform public.admin_log_write('weekend_created', v_id, v_name,
      jsonb_build_object('starts_on', p_starts_on, 'ends_on', p_ends_on,
                         'is_active', coalesce(p_is_active, true), 'volume', v_volume, 'title', v_title));
    return v_id;
  end if;

  select * into v_old from public.weekends where id = p_id for update;
  if not found then
    raise exception 'admin_weekend_unavailable' using errcode = 'no_data_found';
  end if;

  update public.weekends
     set starts_on = p_starts_on, ends_on = p_ends_on, location = v_location,
         is_active = coalesce(p_is_active, v_old.is_active),
         -- One of the two is the name and the other goes; the trigger derives the title of a Volume.
         -- Neither given keeps what the weekend is.
         volume = case when v_title is not null then null
                       when p_volume is not null then p_volume
                       else v_old.volume end,
         title = case when p_volume is not null then null
                      when v_title is not null then v_title
                      else v_old.title end
   where id = p_id
   returning volume, public.weekend_name(title, volume) into v_volume, v_name;

  perform public.admin_log_write(
    case when v_old.is_active and not coalesce(p_is_active, v_old.is_active) then 'weekend_retired'
         when not v_old.is_active and coalesce(p_is_active, v_old.is_active) then 'weekend_restored'
         else 'weekend_updated' end,
    p_id, v_name,
    jsonb_build_object('starts_on', p_starts_on, 'ends_on', p_ends_on,
                       'is_active', coalesce(p_is_active, v_old.is_active), 'volume', v_volume, 'title', v_title));
  return p_id;
end;
$$;

comment on function public.admin_save_weekend(uuid, date, date, text, boolean, integer, text) is
  'Creates a weekend (p_id null) or changes one, and returns its id. A weekend has ONE name: its number '
  '(p_volume, 1 or more, unique) or its own title (p_title, trimmed, 2–40 characters) — both together is '
  'refused. Neither on a new weekend is a Volume and takes the next free number (the highest so far + 1) '
  'and its derived title; neither on an existing one keeps what it is. Location trimmed, 2–80 '
  'characters; ends_on not before starts_on. Retiring (is_active false) hides it from the wizard and '
  'keeps every member''s link. Logged. Raises admin_weekend_location_invalid, admin_weekend_dates_invalid, '
  'admin_weekend_volume_or_title, admin_weekend_volume_invalid, admin_weekend_title_invalid, '
  'admin_weekend_volume_taken, admin_weekend_unavailable, admin_only.';

revoke all on function public.admin_save_weekend(uuid, date, date, text, boolean, integer, text) from public, anon;
grant execute on function public.admin_save_weekend(uuid, date, date, text, boolean, integer, text) to authenticated;

-- ------------------------------------------------------------- the Orgas lists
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
              w.starts_on desc, public.weekend_name(w.title, w.volume);
end;
$$;

comment on function public.admin_weekends() is
  'Every weekend for the Orga: upcoming (soonest first), past (newest first), retired; id, title and '
  'volume as stored (how a weekend reads is public.weekend_name; for a Volume the title is „Volume N“, '
  'for a weekend with a title of its own the number is null), dates, location, is_active, state, '
  'attendee count (banned members left out). Retired last. Raises admin_only.';
create or replace function public.admin_delete_weekend(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_w public.weekends;
  v_codes integer;
  v_members integer;
begin
  perform public.require_admin();
  select * into v_w from public.weekends w where w.id = p_id for update;
  if not found then
    raise exception 'admin_weekend_unavailable' using errcode = 'no_data_found';
  end if;
  if v_w.is_active then
    raise exception 'admin_weekend_active' using errcode = 'check_violation';
  end if;

  select count(*)::integer into v_members from public.profile_weekends pw where pw.weekend_id = p_id;
  with gone as (delete from public.invite_codes c where c.weekend_id = p_id returning 1)
  select count(*)::integer into v_codes from gone;

  delete from public.weekends where id = p_id;  -- profile_weekends cascade

  perform public.admin_log_write('weekend_deleted', p_id, public.weekend_name(v_w.title, v_w.volume),
    jsonb_build_object('volume', v_w.volume, 'starts_on', v_w.starts_on, 'ends_on', v_w.ends_on,
                       'location', v_w.location, 'invite_codes', v_codes, 'members', v_members));
end;
$$;
create or replace function public.admin_add_member_weekend(p_member uuid, p_weekend uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_title text;
begin
  perform public.require_admin();
  if not exists (select 1 from public.profiles where id = p_member) then
    raise exception 'admin_member_unavailable' using errcode = 'no_data_found';
  end if;
  -- From the weekends the Orga still offers; a retired one is restored first.
  select public.weekend_name(w.title, w.volume) into v_title
    from public.weekends w where w.id = p_weekend and w.is_active;
  if not found then
    raise exception 'admin_weekend_unavailable' using errcode = 'no_data_found';
  end if;

  insert into public.profile_weekends (profile_id, weekend_id) values (p_member, p_weekend)
  on conflict do nothing;
  if not found then
    return false;
  end if;

  perform public.admin_log_write('member_weekend_added', p_member, public.account_label(p_member),
    jsonb_build_object('weekend_id', p_weekend, 'weekend_title', v_title));
  return true;
end;
$$;
create or replace function public.admin_remove_member_weekend(p_member uuid, p_weekend uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_title text;
begin
  perform public.require_admin();
  if not exists (select 1 from public.profiles where id = p_member) then
    raise exception 'admin_member_unavailable' using errcode = 'no_data_found';
  end if;

  select public.weekend_name(w.title, w.volume) into v_title from public.weekends w where w.id = p_weekend;
  delete from public.profile_weekends where profile_id = p_member and weekend_id = p_weekend;
  if not found then
    return false;
  end if;

  perform public.admin_log_write('member_weekend_removed', p_member, public.account_label(p_member),
    jsonb_build_object('weekend_id', p_weekend, 'weekend_title', v_title));
  return true;
end;
$$;

-- ------------------------------------------------------------- the dashboard
create or replace function public.admin_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_today date := (now() at time zone 'Europe/Berlin')::date;
  v_next public.weekends;
begin
  perform public.require_admin();

  select * into v_next from public.weekends w
   where w.is_active and w.ends_on >= v_today
   order by w.starts_on, public.weekend_name(w.title, w.volume)
   limit 1;

  return jsonb_build_object(
    'members_complete', (select count(*)::int from public.accounts a join public.profiles p on p.id = a.id
                          where a.banned_at is null and p.completed_at is not null),
    'members_new_this_week', (select count(*)::int from public.accounts a join public.profiles p on p.id = a.id
                               where a.banned_at is null and p.completed_at is not null
                                 and a.created_at > now() - interval '7 days'),
    'members_incomplete', (select count(*)::int from public.accounts a join public.profiles p on p.id = a.id
                            where a.banned_at is null and p.completed_at is null and a.role = 'member'),
    'members_banned', (select count(*)::int from public.accounts a where a.banned_at is not null),
    'reports_open', (select count(*)::int from public.reports r where r.resolved_at is null),
    'invites_active', (select count(*)::int from public.invite_codes c where public.invite_state(c) = 'active'),
    'birthdays_today', coalesce((
      select jsonb_agg(to_jsonb(b) order by b.birthday, b.name)
        from public.admin_birthdays(v_today, v_today) b), '[]'::jsonb),
    'birthdays_this_week', coalesce((
      select jsonb_agg(to_jsonb(b) order by b.birthday, b.name)
        from public.admin_birthdays(v_today + 1, v_today + 6) b), '[]'::jsonb),
    'next_weekend', case when v_next.id is null then null else jsonb_build_object(
      'id', v_next.id, 'title', v_next.title, 'volume', v_next.volume,
      'starts_on', v_next.starts_on, 'ends_on', v_next.ends_on,
      'location', v_next.location,
      'attendees', (select count(*)::int from public.profile_weekends pw
                     where pw.weekend_id = v_next.id and not public.is_banned(pw.profile_id))) end
  );
end;
$$;

comment on function public.admin_overview() is
  'The Orga''s home: counts (complete, new this week, incomplete, banned, open reports, active invites), '
  'the birthdays of today and the coming week, and the next weekend (id, title and volume as stored, '
  'dates, location, attendees) or null. Raises admin_only.';

-- ------------------------------------------------------------- one member for the Orga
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
  '(+ drink_other), emojis, hobbies (+ hobby_other), reading_formats, pets, sub_range, sub_count, autobuy_authors), '
  'her connections (id, name, photo, since, volumes and shared_volumes — the numbers of her Volume weekends; '
  'weekends and shared_weekends — how each one reads, a weekend with a title among them). Never a phone, '
  'never her chats. Raises admin_member_unavailable, admin_only.';

-- ------------------------------------------------------------- invite codes
create or replace function public.admin_invites()
returns table (
  id              uuid,
  code            text,
  label           text,
  max_uses        integer,
  uses            integer,
  remaining       integer,
  expires_at      timestamptz,
  weekend_id      uuid,
  weekend_title   text,
  revoked_at      timestamptz,
  state           text,
  created_at      timestamptz,
  created_by      uuid,
  created_by_name text
)
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
begin
  perform public.require_admin();
  return query
    select c.id, c.code::text, c.label, c.max_uses, c.uses, greatest(c.max_uses - c.uses, 0),
           c.expires_at, c.weekend_id, public.weekend_name(w.title, w.volume), c.revoked_at, public.invite_state(c),
           c.created_at, c.created_by, public.account_label(c.created_by)
      from public.invite_codes c
      left join public.weekends w on w.id = c.weekend_id
     order by (public.invite_state(c) = 'active') desc, c.created_at desc, c.code;
end;
$$;
create or replace function public.admin_invite(p_id uuid)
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
           'id', c.id, 'code', c.code, 'label', c.label, 'max_uses', c.max_uses, 'uses', c.uses,
           'remaining', greatest(c.max_uses - c.uses, 0), 'expires_at', c.expires_at,
           'weekend_id', c.weekend_id, 'weekend_title', public.weekend_name(w.title, w.volume),
           'revoked_at', c.revoked_at,
           'state', public.invite_state(c), 'created_at', c.created_at, 'created_by', c.created_by,
           'created_by_name', public.account_label(c.created_by),
           'joined', coalesce((
             select jsonb_agg(jsonb_build_object(
                      'member_id', a.id, 'name', p.name, 'email', u.email,
                      'avatar_path', p.avatar_path, 'updated_at', p.updated_at,
                      'joined_at', a.created_at, 'completed', p.completed_at is not null,
                      'banned', a.banned_at is not null)
                    order by a.created_at desc, a.id)
               from public.accounts a
               join auth.users u on u.id = a.id
               left join public.profiles p on p.id = a.id
              where a.invite_code_id = c.id), '[]'::jsonb),
           'redeemed', coalesce((
             select jsonb_agg(jsonb_build_object(
                      'member_id', a.id, 'name', p.name, 'email', u.email,
                      'avatar_path', p.avatar_path, 'updated_at', p.updated_at,
                      'joined_at', r.redeemed_at, 'completed', p.completed_at is not null,
                      'banned', a.banned_at is not null)
                    order by r.redeemed_at desc, a.id)
               from public.invite_redemptions r
               join public.accounts a on a.id = r.account_id
               join auth.users u on u.id = a.id
               left join public.profiles p on p.id = a.id
              where r.invite_code_id = c.id), '[]'::jsonb))
    into v_result
    from public.invite_codes c
    left join public.weekends w on w.id = c.weekend_id
   where c.id = p_id;

  if v_result is null then
    raise exception 'admin_invite_unavailable' using errcode = 'no_data_found';
  end if;
  return v_result;
end;
$$;
create or replace function public.admin_create_invite(
  p_label text,
  p_max_uses integer,
  p_expires_at timestamptz default null,
  p_weekend_id uuid default null,
  p_code text default null)
returns table (id uuid, code text)
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := public.require_admin();
  v_label text := nullif(btrim(coalesce(p_label, '')), '');
  v_code text := upper(nullif(btrim(coalesce(p_code, '')), ''));
  v_weekend public.weekends;
  v_base text;
  v_n integer := 1;
  v_id uuid;
begin
  if v_label is not null and char_length(v_label) > 80 then
    raise exception 'admin_invite_label_too_long' using errcode = 'check_violation';
  end if;
  if p_max_uses is null or p_max_uses not between 1 and 1000 then
    raise exception 'admin_invite_max_uses_invalid' using errcode = 'check_violation';
  end if;
  if p_expires_at is not null and p_expires_at <= now() then
    raise exception 'admin_invite_expiry_past' using errcode = 'check_violation';
  end if;
  if p_weekend_id is not null then
    select * into v_weekend from public.weekends w where w.id = p_weekend_id;
    if not found then
      raise exception 'admin_weekend_unavailable' using errcode = 'no_data_found';
    end if;
  end if;

  if v_code is not null then
    if v_code !~ '^[A-Z0-9][A-Z0-9-]{2,30}[A-Z0-9]$' then
      raise exception 'admin_invite_code_invalid' using errcode = 'check_violation';
    end if;
    if exists (select 1 from public.invite_codes c where c.code = v_code::citext) then
      raise exception 'admin_invite_code_taken' using errcode = 'unique_violation';
    end if;
  else
    -- A weekend's code comes from its name: VOLUME1, else from its title (WEEKENDLONDON);
    -- a taken one gets a -2. Without a weekend, as before: from the label and the year.
    if v_weekend.id is not null then
      v_base := public.weekend_code_base(v_weekend.title, v_weekend.volume);
    else
      v_base := public.invite_code_suggestion(v_label, extract(year from now() at time zone 'Europe/Berlin')::integer);
    end if;
    v_code := v_base;
    while exists (select 1 from public.invite_codes c where c.code = v_code::citext) loop
      v_n := v_n + 1;
      v_code := v_base || '-' || v_n;
    end loop;
  end if;

  insert into public.invite_codes (code, label, max_uses, expires_at, weekend_id, created_by)
  values (v_code, coalesce(v_label, public.weekend_name(v_weekend.title, v_weekend.volume)),
          p_max_uses, p_expires_at, p_weekend_id, v_uid)
  returning invite_codes.id into v_id;

  perform public.admin_log_write('invite_created', v_id, v_code,
    jsonb_build_object('max_uses', p_max_uses, 'expires_at', p_expires_at, 'weekend_id', p_weekend_id));

  id := v_id;
  code := v_code;
  return next;
end;
$$;
comment on function public.admin_create_invite(text, integer, timestamptz, uuid, text) is
  'Creates an invite code and returns (id, code). p_code if given (upper-cased, 4–32 of A–Z, 0–9, "-", '
  'unique), else for a weekend its name (VOLUME1, else from its title: WEEKENDLONDON, a taken one with a -2), without a weekend a readable one '
  'from the label and the year, e.g. STILLE26. Label trimmed, ≤ 80 (the weekend''s „Volume N“ when blank and '
  'a weekend is given); max_uses 1–1000; expires_at in the future or null. Logged. Raises '
  'admin_invite_label_too_long, admin_invite_max_uses_invalid, admin_invite_expiry_past, '
  'admin_weekend_unavailable, admin_invite_code_invalid, admin_invite_code_taken, admin_only.';

-- ------------------------------------------------------------- what a member sees
drop function if exists public.member_profile(uuid);
create or replace function public.member_profile(p_id uuid)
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
  autobuy_authors jsonb,
  weekends        jsonb
)
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select p.id, p.name, public.age_from(p.birth_date), p.city, p.avatar_path, p.updated_at,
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
  'What the profile sheet shows of one member: name, age (never the date), city, avatar_path (+ updated_at), '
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

-- ------------------------------------------------------------- matching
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
    select array_agg(x ->> 'volume' order by (x ->> 'volume')::integer),
           array_agg(public.weekend_name(x ->> 'title', (x ->> 'volume')::integer)
                     order by (x ->> 'volume')::integer nulls last, x ->> 'title'),
           count(*)
      into v_shared, v_names, v_n
      from jsonb_array_elements(me.weekends) with ordinality m(x, i)
     where exists (select 1 from jsonb_array_elements(o.weekends) y where y ->> 'id' = x ->> 'id');
    v_sum_ws := v_sum_ws + 3 * case when v_n = 0 then 0 when v_n = 1 then 0.8 else 1 end;
    v_sum_w := v_sum_w + 3;
    if v_n > 0 then
      v_said := v_said || jsonb_build_object('s', least(2.2, 1.6 + 0.3 * v_n),
                  'r', jsonb_build_object('kind', 'weekend', 'volumes', to_jsonb(v_shared::integer[]),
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

comment on function public.matching_compare(matching_side, matching_side, jsonb, integer) is
  'The score of one pair and the reasons behind it, in the order they are said. A weekend reason is '
  '{kind: "weekend", volumes: [3], names: ["Volume 3"]} — the numbers as before (a weekend with a title '
  'of its own has none) and how each one reads beside them (public.weekend_name), Volumes first by '
  'number, titled ones after them.';

comment on function public.matching_sides() is
  'One row per member who may be matched (complete, not banned, not hidden): her city and pin, her '
  'Liebhabbücher, "Nicht meins", SuB-Leichen, weekends ([{id, title, volume}]), her three key lists the '
  'matcher folds, her emojis, her reading language, her Auto-Buy-Autor:innen and her second place. '
  'The identity keys stay inside this function; nothing personal leaves it.';

-- ------------------------------------------------------------- her own export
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
       where v.voter_id = v_uid), '[]'::jsonb)
  );
end;
$$;
comment on function public.export_my_data() is
  'Everything the database holds about the caller as one JSON document (#21, format trappist-export-1): '
  'account (email, role, is_host, hidden, in_suggestions, consent, invite used), profile (her birth_date, job and the "Mehr über dich" fields included, among them Lese-Format, Haustiere and SuB-Höhe, top_screen_covers: the poster path of each top_screens title or null), books (top, hate, sub; with the path of each cover in covers), autobuy_authors (Auto-Buy-Autor:innen: name, Open Library key, best-known work), screens (Serien & Filme: title, TMDB kind and id, year, the path of the poster in covers), '
  'weekends (how each one reads — her own export keeps its number and its title too), connections (with the other member''s name; a request of hers that was declined reads '
  'requested), conversations with all their messages (a number another member shared is left out; a picture as its '
  'kind, its path in chat-media (a GIF from KLIPY: its address there, "url") and its size; a voice message its path, length in ms and waveform, never the audio; a reply the id of the message it answers, "reply_to", null otherwise), her reactions (the emoji and the message they are on: '
  'its conversation and time), her Feed posts (text, visibility, when posted and edited; a photo post its photos: kind, path in feed-media and size, never the bytes), her reactions on posts (the emoji, the post''s time and author) and her comments (text, the address of a GIF at KLIPY, whether a reply, when written and edited, the post''s time and author; one she deleted reads as deleted, without its text), her votes in polls (the post''s time and author, the question, the option she chose and when; a poll of hers its question, options and how many chose each, never who), her '
  'phone, her external links: Instagram, Goodreads, READO, TikTok, Fable, Bookie (handles), her blocks, notification settings (the Feed''s included), the devices she gets push notifications on (added, last '
  'confirmed, browser; never the address or keys). Never another member''s private data (no date of birth, '
  'no number), never reports. Raises not_signed_in.';
