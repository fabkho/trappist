-- The full date of birth (spec 4.1, 4.2, §5, §9; M5).
--
-- `profiles.birth_year` becomes `profiles.birth_date`: the day she was born,
-- required to complete a profile, and from it the exact age (spec 9). The
-- organizer sees birthdays (admin_birthdays, the Orga migration); members never
-- see the date, only the age:
--
--   * the column is not in the select grant of `profiles` any more, so no
--     member reads it through the table, not even of herself; her own date
--     comes back to her through own_birth_date();
--   * map_members(), member_profile(), the inbox and the export of her own
--     data carry age_from(birth_date) for others and the date only for her;
--   * admins read dates through the Orga functions only.
--
-- Judged when written, like the year before it: 18 to 99 years old on the day
-- it is written (birth_date_out_of_range). The date of a member who turns 100
-- later stays valid.
--
-- Existing rows: there is no production data. A stored year becomes 1 January
-- of that year, which keeps every age the app showed (it subtracted years);
-- the seed gives the demo members real dates spread over the year.
--
-- map_members() and member_profile() also learn is_host (the host migration):
-- the app shows a small "Gastgeberin" wherever members see her.

-- -------------------------------------------------------------- the column

alter table public.profiles add column birth_date date;

update public.profiles set birth_date = make_date(birth_year, 1, 1) where birth_year is not null;

alter table public.profiles
  drop constraint profiles_birth_year_sane,
  drop column birth_year;

alter table public.profiles
  -- The real rule (18–99 today) moves with the calendar, so it lives in the
  -- trigger; this one only keeps nonsense out.
  add constraint profiles_birth_date_sane
    check (birth_date is null or birth_date between date '1900-01-01' and date '2200-12-31');

comment on column public.profiles.birth_date is
  'Her date of birth. Members see only the age (age_from, spec 9: exactly), never the date: the column is '
  'outside the select grant; she reads her own through own_birth_date(), admins through the Orga functions. '
  'Must make her 18–99 on the day it is written.';

-- ------------------------------------------------------------------- ages

-- Her birthday in a given year. Born on 29 February, she celebrates on the
-- 28th in a common year: the last day of her month, the day the organizer's
-- birthday list shows her, and the day her age turns (age_from below).
create or replace function public.birthday_in(p_birth_date date, p_year integer)
returns date
language sql
immutable
set search_path = public, pg_catalog
as $$
  select case
           when extract(month from p_birth_date) = 2 and extract(day from p_birth_date) = 29
                and not (p_year % 4 = 0 and (p_year % 100 <> 0 or p_year % 400 = 0))
             then make_date(p_year, 2, 28)
           else make_date(p_year, extract(month from p_birth_date)::integer,
                          extract(day from p_birth_date)::integer)
         end;
$$;

comment on function public.birthday_in(date, integer) is
  'The day a member born on p_birth_date has her birthday in p_year; 29 February falls on the 28th in a '
  'common year. Null for null.';

revoke all on function public.birthday_in(date, integer) from public, anon;
grant execute on function public.birthday_in(date, integer) to authenticated;

-- Exact (spec 9): her age today in Germany, in completed years, turning on her
-- birthday as birthday_in() places it.
create or replace function public.age_from(p_birth_date date)
returns integer
language sql
stable
set search_path = public, pg_catalog
as $$
  with t as (select (now() at time zone 'Europe/Berlin')::date as today)
  select (extract(year from t.today) - extract(year from p_birth_date))::integer
         - case when t.today < public.birthday_in(p_birth_date, extract(year from t.today)::integer)
                then 1 else 0 end
    from t;
$$;

comment on function public.age_from(date) is
  'Her age today (Europe/Berlin) in completed years, turning on her birthday (birthday_in: 29 February on '
  'the 28th in a common year): the age the app shows. Null for null.';

revoke all on function public.age_from(date) from public, anon;
grant execute on function public.age_from(date) to authenticated;

-- ------------------------------------------------------------- write rules

create or replace function public.profiles_prepare()
returns trigger
language plpgsql
-- Definer only so it may call jitter_point(), which is not the API's to call.
security definer
set search_path = public, pg_catalog
as $$
declare
  steps constant text[] := array['about', 'photo', 'weekends-genre', 'top', 'hate', 'bio'];
  moved record;
begin
  -- Blank is absent. A form that sends "" for an untouched field must not
  -- store an empty string the constraints then have to argue about.
  new.name        := nullif(btrim(new.name), '');
  new.city        := nullif(btrim(new.city), '');
  new.genre_other := nullif(btrim(new.genre_other), '');
  new.bio         := nullif(btrim(new.bio), '');

  if not coalesce('andere' = any(new.genres), false) then
    new.genre_other := null;
  end if;

  -- Judged when written, against the day it is written: a member who was 99
  -- last month is not locked out of editing her bio by her birthday. A date in
  -- the future is no age at all.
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

create or replace function public.profile_missing(p_id uuid)
returns text[]
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select array_remove(array[
    case when p.name is null then 'name' end,
    case when p.birth_date is null then 'birth_date' end,
    case when p.city is null or p.lat is null or p.lng is null then 'city' end,
    case when p.genres is null or cardinality(p.genres) = 0 then 'genres' end,
    case when 'andere' = any(p.genres) and p.genre_other is null then 'genre_other' end,
    case when not exists (select 1 from public.profile_weekends w where w.profile_id = p.id)
         then 'weekends' end,
    case when not exists (select 1 from public.books b where b.profile_id = p.id and b.kind = 'top')
         then 'top_books' end
  ], null)
  from public.profiles p
  where p.id = p_id;
$$;

comment on function public.profile_missing(uuid) is
  'Keys of the required fields a profile still lacks: name, birth_date, city, genres, genre_other, '
  'weekends, top_books. Empty when complete enough to be completed; null when there is no such profile.';

create or replace function public.profiles_keep_minimum()
returns trigger
language plpgsql
set search_path = public, pg_catalog
as $$
begin
  if old.completed_at is not null and new.completed_at is not null
     and (new.name is null or new.birth_date is null or new.city is null
          or new.genres is null or cardinality(new.genres) = 0) then
    raise exception 'profile_field_required' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

-- ------------------------------------------------------------- privileges

-- Every column but the date, so a member reads profiles as before and never a
-- birthday. A select naming birth_date (or `*`) is refused on privilege.
revoke select on public.profiles from authenticated;
grant select (id, name, completed_at, created_at, updated_at, city, lat, lng, genre_other, bio,
              avatar_path, wizard_step, genres)
  on public.profiles to authenticated;
grant update (birth_date) on public.profiles to authenticated;

create or replace function public.own_birth_date()
returns date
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
  return (select birth_date from public.profiles where id = v_uid);
end;
$$;

comment on function public.own_birth_date() is
  'The caller''s own date of birth (null before she gave it), for her wizard and profile. Nobody reads '
  'another member''s date: members see ages only.';

revoke all on function public.own_birth_date() from public, anon;
grant execute on function public.own_birth_date() to authenticated;

-- --------------------------------------------------- the map and the sheet

drop function public.map_members();

create function public.map_members()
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
  is_me       boolean,
  is_host     boolean
)
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select p.id, p.name, public.age_from(p.birth_date), p.city, p.lat, p.lng,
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
  'date), city, the jittered lat/lng, avatar_path (+ updated_at as its version), weekend_ids, is_host (the '
  'Gastgeberin). Empty while her own profile is not complete. No other accounts field.';

revoke all on function public.map_members() from public, anon;
grant execute on function public.map_members() to authenticated;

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
  is_host        boolean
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
         coalesce((select a.is_host from public.accounts a where a.id = p.id), false)
    from public.profiles p
   where p.id = p_id
     and (p.id = auth.uid() or public.member_visible(p.id));
$$;

comment on function public.member_profile(uuid) is
  'What the profile sheet shows of one member: name, age (never the date), city, avatar_path (+ updated_at), '
  'weekend titles, genres (+ genre_other), top and hate books [{title, author}] in order, bio, is_host (the '
  'Gastgeberin). No row when the caller may not see her (member_visible) — indistinguishable from no such '
  'member. No other accounts field, no phone.';

revoke all on function public.member_profile(uuid) from public, anon;
grant execute on function public.member_profile(uuid) to authenticated;

-- The year version is gone with its column.
drop function public.age_from(integer);

-- ------------------------------------------------------------------ export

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

    'blocks', coalesce((
      select jsonb_agg(jsonb_build_object('member_id', o.id, 'member_name', o.name, 'created_at', b.created_at)
             order by b.created_at desc, o.id)
        from public.blocks b
        join public.profiles o on o.id = b.blocked_id
       where b.blocker_id = v_uid), '[]'::jsonb),

    'notification_prefs', (
      select jsonb_build_object('requests', n.requests, 'messages', n.messages, 'accepts', n.accepts,
                                'updated_at', n.updated_at)
        from public.get_notification_prefs() n)
  );
end;
$$;

comment on function public.export_my_data() is
  'Everything the database holds about the caller as one JSON document (#21, format trappist-export-1): '
  'account (email, role, is_host, consent, invite used), profile (her birth_date included), books, weekends, '
  'connections (with the other member''s name; a request of hers that was declined reads requested), '
  'conversations with all their messages (a number another member shared is left out), her phone, her '
  'blocks, notification settings. Never another member''s private data (no date of birth, no number), '
  'never reports. Raises not_signed_in.';
