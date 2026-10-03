-- The Orga area (spec 4.6, §5, §9; #23, #24, #25, #26).
--
-- Everything the organizer does in the app's fourth tab, as security-definer
-- functions that refuse anybody but an admin (admin_only) and that never need
-- her own profile: the owner's admin account never completes one and stays
-- invisible to members, and every function here works for it all the same.
-- Admins still cannot read a chat, not even a reported one: nothing here
-- returns a message.
--
--   my_role()                               is_admin, is_host of the caller (the tab bar)
--   admin_overview()                        counts, birthdays today and this week, the next weekend
--   admin_birthdays(from, to)               birthdays in a range (year wrap, 29 February)
--   admin_weekends()                        upcoming, past, retired, with attendee counts
--   admin_save_weekend(id, title, starts_on, ends_on, location, is_active)
--   admin_weekend_attendees(id)
--   admin_invites()                         codes with usage, remaining, expiry, weekend, state
--   admin_create_invite(label, max_uses, expires_at, weekend_id, code)
--   admin_invite(id)                        one code and who joined with it
--   admin_revoke_invite(id)
--   admin_members(search, filter)           all | incomplete | admin | banned
--   admin_member(id)                        profile and account facts
--   admin_reports(include_resolved)         the queue (M4), now with who resolved and the faces
--   admin_report(id)                        one report, whether it came from a chat
--   admin_resolve_report(id)
--   ban_member(id, reason), unban_member(id)
--   admin_log_entries(limit, before)        the Protokoll
--
-- Every function that changes something writes one line to admin_log (who,
-- what, which, when). Reading is not logged.
--
-- Refusals are keys (admin_*), worded by web/app/data/admin.ts.

-- -------------------------------------------------------------- the guard

create or replace function public.require_admin()
returns uuid
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'admin_only' using errcode = 'insufficient_privilege';
  end if;
  return auth.uid();
end;
$$;

comment on function public.require_admin() is
  'Raises admin_only unless the caller is an admin who is not banned; returns her id. The first line of '
  'every Orga function. Needs no profile.';

revoke all on function public.require_admin() from public, anon, authenticated;

-- How an admin or member is named in the Orga area: her name, else her address
-- (an admin without a profile has no name).
create or replace function public.account_label(p_id uuid)
returns text
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select coalesce((select p.name from public.profiles p where p.id = p_id),
                  (select u.email::text from auth.users u where u.id = p_id));
$$;

revoke all on function public.account_label(uuid) from public, anon, authenticated;

-- --------------------------------------------------------------- the log

create table public.admin_log (
  id           bigint generated always as identity primary key,
  at           timestamptz not null default clock_timestamp(),
  actor_id     uuid references auth.users on delete set null,
  -- Who and what at the moment it happened, so a line still reads after the
  -- admin or the member is gone.
  actor_label  text,
  action       text not null,
  target_id    uuid,
  target_label text,
  detail       jsonb not null default '{}'::jsonb,
  constraint admin_log_action_known check (action in (
    'weekend_created', 'weekend_updated', 'weekend_retired', 'weekend_restored',
    'invite_created', 'invite_revoked',
    'member_banned', 'member_unbanned',
    'report_resolved'))
);

comment on table public.admin_log is
  'The Protokoll (spec 4.6): one line per change an admin made through the Orga functions: actor, action, '
  'target (id and a label as it was), detail, when. Written only by those functions; read by admins '
  'through admin_log_entries().';

create index admin_log_at_idx on public.admin_log (at desc, id desc);

alter table public.admin_log enable row level security;
revoke all on public.admin_log from anon, authenticated;

create or replace function public.admin_log_write(
  p_action text, p_target_id uuid, p_target_label text, p_detail jsonb default '{}'::jsonb)
returns void
language sql
security definer
set search_path = public, pg_catalog
as $$
  insert into public.admin_log (actor_id, actor_label, action, target_id, target_label, detail)
  values (auth.uid(), public.account_label(auth.uid()), p_action, p_target_id, p_target_label,
          coalesce(p_detail, '{}'::jsonb));
$$;

revoke all on function public.admin_log_write(text, uuid, text, jsonb) from public, anon, authenticated;

create or replace function public.admin_log_entries(p_limit integer default 50, p_before timestamptz default null)
returns table (
  id           bigint,
  at           timestamptz,
  actor_id     uuid,
  actor_name   text,
  action       text,
  target_id    uuid,
  target_label text,
  detail       jsonb
)
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
begin
  perform public.require_admin();
  return query
    select l.id, l.at, l.actor_id, coalesce(public.account_label(l.actor_id), l.actor_label),
           l.action, l.target_id, l.target_label, l.detail
      from public.admin_log l
     where p_before is null or l.at < p_before
     order by l.at desc, l.id desc
     limit least(greatest(coalesce(p_limit, 50), 1), 200);
end;
$$;

comment on function public.admin_log_entries(integer, timestamptz) is
  'The Protokoll, newest first: lines older than p_before (null: the newest), at most p_limit (default 50, '
  '1–200). actor_name is her name (or address) now, else as it was. Actions: weekend_created, '
  'weekend_updated, weekend_retired, weekend_restored, invite_created, invite_revoked, member_banned, '
  'member_unbanned, report_resolved. Raises admin_only.';

revoke all on function public.admin_log_entries(integer, timestamptz) from public, anon;
grant execute on function public.admin_log_entries(integer, timestamptz) to authenticated;

-- ---------------------------------------------------------------- my_role

create or replace function public.my_role()
returns table (is_admin boolean, is_host boolean)
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  return query
    select public.is_admin(),
           coalesce((select a.is_host from public.accounts a where a.id = auth.uid() and a.banned_at is null), false);
end;
$$;

comment on function public.my_role() is
  'The caller''s own role: is_admin (an admin, not banned: the Orga tab), is_host (the Gastgeberin). One row.';

revoke all on function public.my_role() from public, anon;
grant execute on function public.my_role() to authenticated;

-- --------------------------------------------------------------- birthdays

create or replace function public.admin_birthdays(p_from date, p_to date)
returns table (
  member_id   uuid,
  name        text,
  avatar_path text,
  updated_at  timestamptz,
  city        text,
  birth_date  date,
  birthday    date,
  turning     integer
)
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
begin
  perform public.require_admin();
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 366 then
    raise exception 'admin_range_invalid' using errcode = 'check_violation';
  end if;

  -- Every year the range touches (at most two), each member's birthday in it,
  -- the first one inside the range. Members with a complete profile who are
  -- not banned: the ones the organizer would congratulate.
  return query
    select p.id, p.name, p.avatar_path, p.updated_at, p.city, p.birth_date, b.day,
           (extract(year from b.day) - extract(year from p.birth_date))::integer
      from public.profiles p
      cross join lateral (
        select min(public.birthday_in(p.birth_date, y)) as day
          from generate_series(extract(year from p_from)::integer, extract(year from p_to)::integer) as y
         where public.birthday_in(p.birth_date, y) between p_from and p_to) b
     where p.birth_date is not null
       and p.completed_at is not null
       and not public.is_banned(p.id)
       and b.day is not null
     order by b.day, p.name, p.id;
end;
$$;

comment on function public.admin_birthdays(date, date) is
  'Members (complete, not banned) whose birthday falls between p_from and p_to (inclusive, at most 366 days, '
  'across a new year too), soonest first: name, avatar_path (+ updated_at), city, birth_date, birthday (the '
  'day in the range; 29 February on the 28th in a common year), turning (the age she becomes). Raises '
  'admin_range_invalid, admin_only.';

revoke all on function public.admin_birthdays(date, date) from public, anon;
grant execute on function public.admin_birthdays(date, date) to authenticated;

-- ---------------------------------------------------------------- weekends

create or replace function public.admin_weekends()
returns table (
  id         uuid,
  title      text,
  starts_on  date,
  ends_on    date,
  location   text,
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
    select w.id, w.title, w.starts_on, w.ends_on, w.location, w.is_active, s.state,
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
  'retired (is_active false), each with its state and attendees (linked members who are not banned). '
  'Raises admin_only.';

revoke all on function public.admin_weekends() from public, anon;
grant execute on function public.admin_weekends() to authenticated;

create or replace function public.admin_save_weekend(
  p_id uuid,
  p_title text,
  p_starts_on date,
  p_ends_on date,
  p_location text,
  p_is_active boolean default true)
returns uuid
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_old public.weekends;
  v_id uuid;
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

  if p_id is null then
    insert into public.weekends (title, starts_on, ends_on, location, is_active)
    values (v_title, p_starts_on, p_ends_on, v_location, coalesce(p_is_active, true))
    returning id into v_id;
    perform public.admin_log_write('weekend_created', v_id, v_title,
      jsonb_build_object('starts_on', p_starts_on, 'ends_on', p_ends_on, 'is_active', coalesce(p_is_active, true)));
    return v_id;
  end if;

  select * into v_old from public.weekends where id = p_id for update;
  if not found then
    raise exception 'admin_weekend_unavailable' using errcode = 'no_data_found';
  end if;

  update public.weekends
     set title = v_title, starts_on = p_starts_on, ends_on = p_ends_on, location = v_location,
         is_active = coalesce(p_is_active, v_old.is_active)
   where id = p_id;

  perform public.admin_log_write(
    case when v_old.is_active and not coalesce(p_is_active, v_old.is_active) then 'weekend_retired'
         when not v_old.is_active and coalesce(p_is_active, v_old.is_active) then 'weekend_restored'
         else 'weekend_updated' end,
    p_id, v_title,
    jsonb_build_object('starts_on', p_starts_on, 'ends_on', p_ends_on,
                       'is_active', coalesce(p_is_active, v_old.is_active)));
  return p_id;
end;
$$;

comment on function public.admin_save_weekend(uuid, text, date, date, text, boolean) is
  'Creates a weekend (p_id null) or changes one, and returns its id. Title and location trimmed, 2–80 '
  'characters; ends_on not before starts_on. Retiring (is_active false) hides it from the wizard and keeps '
  'every member''s link. Logged. Raises admin_weekend_title_invalid, admin_weekend_location_invalid, '
  'admin_weekend_dates_invalid, admin_weekend_unavailable, admin_only.';

revoke all on function public.admin_save_weekend(uuid, text, date, date, text, boolean) from public, anon;
grant execute on function public.admin_save_weekend(uuid, text, date, date, text, boolean) to authenticated;

create or replace function public.admin_weekend_attendees(p_id uuid)
returns table (
  member_id   uuid,
  name        text,
  avatar_path text,
  updated_at  timestamptz,
  city        text,
  completed   boolean
)
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
begin
  perform public.require_admin();
  if not exists (select 1 from public.weekends where id = p_id) then
    raise exception 'admin_weekend_unavailable' using errcode = 'no_data_found';
  end if;
  return query
    select p.id, p.name, p.avatar_path, p.updated_at, p.city, p.completed_at is not null
      from public.profile_weekends pw
      join public.profiles p on p.id = pw.profile_id
     where pw.weekend_id = p_id
       and not public.is_banned(p.id)
     order by p.name nulls last, p.id;
end;
$$;

comment on function public.admin_weekend_attendees(uuid) is
  'The members linked to weekend p_id who are not banned, by name: name, avatar_path (+ updated_at), city, '
  'completed (an unfinished profile can already have picked it). Raises admin_weekend_unavailable, admin_only.';

revoke all on function public.admin_weekend_attendees(uuid) from public, anon;
grant execute on function public.admin_weekend_attendees(uuid) to authenticated;

-- ------------------------------------------------------------ invite codes

alter table public.invite_codes
  add column weekend_id uuid references public.weekends on delete set null,
  add column revoked_at timestamptz,
  add column revoked_by uuid references auth.users on delete set null;

comment on column public.invite_codes.weekend_id is
  'The weekend the code was handed out for, if any (the QR on the weekend''s handout). Informational.';
comment on column public.invite_codes.revoked_at is
  'When an admin withdrew the code (admin_revoke_invite). A revoked code is refused at signup like an '
  'expired one (invite_code_revoked).';

-- The signup gate as before, refusing a revoked code too.
create or replace function public.signup_invite(p_meta jsonb, p_lock boolean)
returns public.invite_codes
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_code text := nullif(trim(p_meta ->> 'invite_code'), '');
  v_terms text := p_meta ->> 'terms_accepted';
  v_invite public.invite_codes%rowtype;
begin
  if v_code is null then
    raise exception 'invite_code_required' using errcode = 'check_violation';
  end if;

  if v_terms is distinct from 'true' then
    raise exception 'terms_required' using errcode = 'check_violation';
  end if;

  if p_lock then
    select * into v_invite from public.invite_codes where code = v_code::citext for update;
  else
    select * into v_invite from public.invite_codes where code = v_code::citext;
  end if;

  if not found then
    raise exception 'invite_code_invalid' using errcode = 'check_violation';
  end if;
  if v_invite.revoked_at is not null then
    raise exception 'invite_code_revoked' using errcode = 'check_violation';
  end if;
  if v_invite.expires_at is not null and v_invite.expires_at <= now() then
    raise exception 'invite_code_expired' using errcode = 'check_violation';
  end if;
  if v_invite.uses >= v_invite.max_uses then
    raise exception 'invite_code_exhausted' using errcode = 'check_violation';
  end if;

  return v_invite;
end;
$$;

revoke all on function public.signup_invite(jsonb, boolean) from public, anon, authenticated;

create or replace function public.invite_code_valid(p_code text)
returns boolean
language sql
security definer
set search_path = public, pg_catalog
stable
as $$
  select exists (
    select 1 from public.invite_codes c
    where c.code = p_code::citext
      and c.revoked_at is null
      and c.uses < c.max_uses
      and (c.expires_at is null or c.expires_at > now())
  );
$$;

-- What a code is, as the organizer reads it.
create or replace function public.invite_state(c public.invite_codes)
returns text
language sql
stable
set search_path = public, pg_catalog
as $$
  select case when c.revoked_at is not null then 'revoked'
              when c.uses >= c.max_uses then 'used_up'
              when c.expires_at is not null and c.expires_at <= now() then 'expired'
              else 'active' end;
$$;

revoke all on function public.invite_state(public.invite_codes) from public, anon, authenticated;

-- A readable code from a label or a weekend title: its first word that says
-- something (umlauts spelled out, no articles), at most eight letters, and the
-- year's two digits — "Die Stille des Waldes", 2026 → STILLE26.
create or replace function public.invite_code_suggestion(p_text text, p_year integer)
returns text
language sql
stable
set search_path = public, pg_catalog
as $$
  with words as (
    select w, ord
      from regexp_split_to_table(
             upper(translate(replace(replace(replace(replace(coalesce(p_text, ''),
               'ä', 'ae'), 'ö', 'oe'), 'ü', 'ue'), 'ß', 'ss'),
               'ÄÖÜáàâéèêíìîóòôúùûç', 'AOUaaaeeeiiiooouuuc')),
             '[^A-Z0-9]+') with ordinality as t(w, ord)
     where char_length(w) >= 3
       and w not in ('DIE', 'DER', 'DAS', 'DEN', 'DEM', 'DES', 'EIN', 'EINE', 'EINER', 'UND', 'AM', 'IM',
                     'AN', 'AUF', 'MIT', 'VON', 'VOM', 'ZUM', 'ZUR', 'FUER', 'THE', 'AND', 'OF')
       and w !~ '^[0-9]+$'
  )
  select coalesce((select left(w, 8) from words order by ord limit 1), 'TRAPPIST')
         || lpad((coalesce(p_year, extract(year from now())::integer) % 100)::text, 2, '0');
$$;

revoke all on function public.invite_code_suggestion(text, integer) from public, anon, authenticated;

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
           c.expires_at, c.weekend_id, w.title, c.revoked_at, public.invite_state(c),
           c.created_at, c.created_by, public.account_label(c.created_by)
      from public.invite_codes c
      left join public.weekends w on w.id = c.weekend_id
     order by (public.invite_state(c) = 'active') desc, c.created_at desc, c.code;
end;
$$;

comment on function public.admin_invites() is
  'Every invite code, active ones first, newest first: code, label, max_uses, uses, remaining, expires_at, '
  'weekend (id, title), revoked_at, state (active | used_up | expired | revoked), created_at, created_by '
  '(+ name). Codes are readable by admins only, never by members. Raises admin_only.';

revoke all on function public.admin_invites() from public, anon;
grant execute on function public.admin_invites() to authenticated;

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
    v_base := public.invite_code_suggestion(
      coalesce(v_weekend.title, v_label),
      coalesce(extract(year from v_weekend.starts_on)::integer,
               extract(year from now() at time zone 'Europe/Berlin')::integer));
    v_code := v_base;
    while exists (select 1 from public.invite_codes c where c.code = v_code::citext) loop
      v_n := v_n + 1;
      v_code := v_base || '-' || v_n;
    end loop;
  end if;

  insert into public.invite_codes (code, label, max_uses, expires_at, weekend_id, created_by)
  values (v_code, coalesce(v_label, v_weekend.title), p_max_uses, p_expires_at, p_weekend_id, v_uid)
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
  'unique), else a readable one from the weekend''s title or the label and the year, e.g. STILLE26 (STILLE26-2 '
  'when taken). Label trimmed, ≤ 80 (the weekend''s title when blank and a weekend is given); max_uses 1–1000; '
  'expires_at in the future or null. Logged. Raises admin_invite_label_too_long, admin_invite_max_uses_invalid, '
  'admin_invite_expiry_past, admin_weekend_unavailable, admin_invite_code_invalid, admin_invite_code_taken, '
  'admin_only.';

revoke all on function public.admin_create_invite(text, integer, timestamptz, uuid, text) from public, anon;
grant execute on function public.admin_create_invite(text, integer, timestamptz, uuid, text) to authenticated;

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
           'weekend_id', c.weekend_id, 'weekend_title', w.title, 'revoked_at', c.revoked_at,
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
              where a.invite_code_id = c.id), '[]'::jsonb))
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

comment on function public.admin_invite(uuid) is
  'One invite code as admin_invites() reads it, plus joined: the accounts that came in on it [{member_id, '
  'name (null before the wizard), email, avatar_path, updated_at, joined_at, completed, banned}], newest '
  'first. Raises admin_invite_unavailable, admin_only.';

revoke all on function public.admin_invite(uuid) from public, anon;
grant execute on function public.admin_invite(uuid) to authenticated;

create or replace function public.admin_revoke_invite(p_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := public.require_admin();
  v_row public.invite_codes;
begin
  select * into v_row from public.invite_codes where id = p_id for update;
  if not found then
    raise exception 'admin_invite_unavailable' using errcode = 'no_data_found';
  end if;
  -- Idempotent: revoked once is revoked, at the first moment.
  if v_row.revoked_at is not null then
    return v_row.revoked_at;
  end if;

  update public.invite_codes set revoked_at = now(), revoked_by = v_uid where id = p_id
  returning revoked_at into v_row.revoked_at;
  perform public.admin_log_write('invite_revoked', p_id, v_row.code::text, '{}'::jsonb);
  return v_row.revoked_at;
end;
$$;

comment on function public.admin_revoke_invite(uuid) is
  'Withdraws an invite code: nobody signs up with it any more (invite_code_revoked), the accounts that came '
  'in on it stay. Idempotent; returns when it was revoked. Logged. Raises admin_invite_unavailable, admin_only.';

revoke all on function public.admin_revoke_invite(uuid) from public, anon;
grant execute on function public.admin_revoke_invite(uuid) to authenticated;

-- ----------------------------------------------------------------- members

create or replace function public.admin_members(p_search text default null, p_filter text default 'all')
returns table (
  id          uuid,
  name        text,
  email       text,
  avatar_path text,
  updated_at  timestamptz,
  city        text,
  role        text,
  is_host     boolean,
  completed   boolean,
  banned      boolean,
  joined_at   timestamptz
)
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_filter text := coalesce(p_filter, 'all');
  v_search text := nullif(btrim(coalesce(p_search, '')), '');
begin
  perform public.require_admin();
  if v_filter not in ('all', 'incomplete', 'admin', 'banned') then
    raise exception 'admin_filter_invalid' using errcode = 'check_violation';
  end if;

  return query
    select a.id, p.name, u.email::text, p.avatar_path, p.updated_at, p.city, a.role::text, a.is_host,
           p.completed_at is not null, a.banned_at is not null, a.created_at
      from public.accounts a
      join auth.users u on u.id = a.id
      left join public.profiles p on p.id = a.id
     where case v_filter
             when 'all' then a.banned_at is null
             -- Members still in the wizard; an admin who never fills in a
             -- profile (the owner's account) is not one of them.
             when 'incomplete' then a.banned_at is null and p.completed_at is null and a.role = 'member'
             when 'admin' then a.banned_at is null and a.role = 'admin'
             else a.banned_at is not null
           end
       and (v_search is null
            or p.name ilike '%' || v_search || '%'
            or u.email ilike '%' || v_search || '%'
            or p.city ilike '%' || v_search || '%')
     order by p.name nulls last, u.email, a.id;
end;
$$;

comment on function public.admin_members(text, text) is
  'The member list: p_filter all (not banned) | incomplete (members, not admins, still in the wizard) | '
  'admin | banned, p_search matched in name, address and city. id, name, email, avatar_path (+ updated_at), '
  'city, role, is_host, completed, banned, joined_at; by name. Raises admin_filter_invalid, admin_only.';

revoke all on function public.admin_members(text, text) from public, anon;
grant execute on function public.admin_members(text, text) to authenticated;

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
           'id', a.id, 'email', u.email, 'role', a.role, 'is_host', a.is_host,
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
           'genres', coalesce(to_jsonb(p.genres), '[]'::jsonb), 'genre_other', p.genre_other,
           'top_books', coalesce((select jsonb_agg(jsonb_build_object('title', b.title, 'author', b.author)
                                                   order by b.position)
                                    from public.books b where b.profile_id = a.id and b.kind = 'top'), '[]'::jsonb),
           'hate_books', coalesce((select jsonb_agg(jsonb_build_object('title', b.title, 'author', b.author)
                                                    order by b.position)
                                     from public.books b where b.profile_id = a.id and b.kind = 'hate'), '[]'::jsonb),
           'bio', p.bio,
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
   where a.id = p_id;

  if v_result is null then
    raise exception 'admin_member_unavailable' using errcode = 'no_data_found';
  end if;
  return v_result;
end;
$$;

comment on function public.admin_member(uuid) is
  'One member for the organizer: account (email, role, is_host, joined_at, consent, invite {id, code, label}), '
  'profile (name, photo, city, birth_date, age, weekends, genres, books, bio; completed, missing keys), ban '
  '(banned, banned_at, banned_by + name, ban_reason), reports about her (all, open). Never her chats, never '
  'her phone. Raises admin_member_unavailable, admin_only.';

revoke all on function public.admin_member(uuid) from public, anon;
grant execute on function public.admin_member(uuid) to authenticated;

-- -------------------------------------------------------------------- ban

create or replace function public.ban_member(p_member uuid, p_reason text default null)
returns timestamptz
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := public.require_admin();
  v_account public.accounts;
  v_email text;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if p_member is null or p_member = v_uid then
    raise exception 'admin_ban_self' using errcode = 'check_violation';
  end if;
  if v_reason is not null and char_length(v_reason) > 500 then
    raise exception 'admin_ban_reason_too_long' using errcode = 'check_violation';
  end if;

  -- Two admins banning at once must not leave the circle without one.
  perform pg_advisory_xact_lock(hashtextextended('last_admin', 0));

  select * into v_account from public.accounts where id = p_member for update;
  if not found then
    raise exception 'admin_member_unavailable' using errcode = 'no_data_found';
  end if;
  if v_account.is_host then
    raise exception 'admin_ban_host' using errcode = 'check_violation';
  end if;
  if v_account.banned_at is not null then
    return v_account.banned_at;
  end if;
  if v_account.role = 'admin' and not exists (
       select 1 from public.accounts where role = 'admin' and banned_at is null and id <> p_member) then
    raise exception 'admin_ban_last_admin' using errcode = 'check_violation';
  end if;

  select email into v_email from auth.users where id = p_member;

  update public.accounts
     set banned_at = now(), banned_by = v_uid, ban_reason = v_reason
   where id = p_member;

  if v_email is not null then
    insert into public.banned_emails (email, banned_by, member_id)
    values (v_email, v_uid, p_member)
    on conflict (email) do update set banned_at = now(), banned_by = excluded.banned_by,
                                      member_id = excluded.member_id;
  end if;

  -- GoTrue: no refresh, no new session, from now on. A far-future time rather
  -- than 'infinity', which GoTrue cannot read. Her open sessions go too.
  update auth.users set banned_until = now() + interval '100 years' where id = p_member;
  delete from auth.sessions where user_id = p_member;

  perform public.admin_log_write('member_banned', p_member,
    coalesce(public.account_label(p_member), v_email), jsonb_build_object('reason', v_reason));
  return now();
end;
$$;

comment on function public.ban_member(uuid, text) is
  'Bans member p_member (spec 4.6): her account is locked (banned_at, banned_by, the optional reason ≤ 500), '
  'nothing is deleted; she is invisible to everyone and every request of hers is refused at once '
  '(visible_between, api_request_guard); GoTrue refuses her (banned_until, sessions ended); her address may '
  'not sign up again (banned_emails). Idempotent; returns when. Logged. Raises admin_ban_self, admin_ban_host, '
  'admin_ban_last_admin, admin_ban_reason_too_long, admin_member_unavailable, admin_only.';

revoke all on function public.ban_member(uuid, text) from public, anon;
grant execute on function public.ban_member(uuid, text) to authenticated;

create or replace function public.unban_member(p_member uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_account public.accounts;
  v_email text;
begin
  perform public.require_admin();
  select * into v_account from public.accounts where id = p_member for update;
  if not found then
    raise exception 'admin_member_unavailable' using errcode = 'no_data_found';
  end if;
  if v_account.banned_at is null then
    return;
  end if;

  select email into v_email from auth.users where id = p_member;

  update public.accounts set banned_at = null, banned_by = null, ban_reason = null where id = p_member;
  delete from public.banned_emails where member_id = p_member or email = v_email::citext;
  update auth.users set banned_until = null where id = p_member;

  perform public.admin_log_write('member_unbanned', p_member,
    coalesce(public.account_label(p_member), v_email), '{}'::jsonb);
end;
$$;

comment on function public.unban_member(uuid) is
  'Lifts the ban of p_member: visible again with everything she had, may sign in again, her address may sign '
  'up again. Idempotent. Logged. Raises admin_member_unavailable, admin_only.';

revoke all on function public.unban_member(uuid) from public, anon;
grant execute on function public.unban_member(uuid) to authenticated;

-- ---------------------------------------------------------------- reports

alter table public.reports
  add column resolved_by uuid references auth.users on delete set null;

comment on column public.reports.resolved_by is 'The admin who marked it done (admin_resolve_report).';

drop function public.admin_reports(boolean);

create function public.admin_reports(p_include_resolved boolean default false)
returns table (
  id                   uuid,
  reason               text,
  note                 text,
  created_at           timestamptz,
  resolved_at          timestamptz,
  conversation_id      uuid,
  reporter_id          uuid,
  reporter_name        text,
  reported_id          uuid,
  reported_name        text,
  from_chat            boolean,
  resolved_by          uuid,
  resolved_by_name     text,
  reporter_avatar_path text,
  reporter_updated_at  timestamptz,
  reported_avatar_path text,
  reported_updated_at  timestamptz,
  reported_banned      boolean
)
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
begin
  perform public.require_admin();
  return query
    select r.id, r.reason, r.note, r.created_at, r.resolved_at, r.conversation_id,
           r.reporter_id, rp.name, r.reported_id, dp.name,
           r.conversation_id is not null, r.resolved_by, public.account_label(r.resolved_by),
           rp.avatar_path, rp.updated_at, dp.avatar_path, dp.updated_at, public.is_banned(r.reported_id)
      from public.reports r
      left join public.profiles rp on rp.id = r.reporter_id
      join public.profiles dp on dp.id = r.reported_id
     where p_include_resolved or r.resolved_at is null
     order by r.created_at desc, r.id;
end;
$$;

comment on function public.admin_reports(boolean) is
  'The organizer''s report queue: open reports newest first (resolved ones too with p_include_resolved), '
  'with both members'' names and photos, from_chat, who resolved it, whether the reported member is banned. '
  'reporter_* are null once the reporter has deleted her account. Never a message. Raises admin_only.';

revoke all on function public.admin_reports(boolean) from public, anon;
grant execute on function public.admin_reports(boolean) to authenticated;

create or replace function public.admin_report(p_id uuid)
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
           'id', r.id, 'reason', r.reason, 'note', r.note, 'created_at', r.created_at,
           -- Whether it came from a chat: never the chat. Admins cannot read it.
           'from_chat', r.conversation_id is not null,
           'resolved_at', r.resolved_at, 'resolved_by', r.resolved_by,
           'resolved_by_name', public.account_label(r.resolved_by),
           'reporter', case when rp.id is null then null
                            else jsonb_build_object('id', rp.id, 'name', rp.name, 'avatar_path', rp.avatar_path,
                                                    'updated_at', rp.updated_at) end,
           'reported', jsonb_build_object('id', dp.id, 'name', dp.name, 'avatar_path', dp.avatar_path,
                                          'updated_at', dp.updated_at, 'banned', public.is_banned(dp.id),
                                          'reports', (select count(*)::int from public.reports x
                                                       where x.reported_id = dp.id)))
    into v_result
    from public.reports r
    left join public.profiles rp on rp.id = r.reporter_id
    join public.profiles dp on dp.id = r.reported_id
   where r.id = p_id;

  if v_result is null then
    raise exception 'admin_report_unavailable' using errcode = 'no_data_found';
  end if;
  return v_result;
end;
$$;

comment on function public.admin_report(uuid) is
  'One report: reason, note, created_at, from_chat (never the chat itself), resolved_at, resolved_by (+ name), '
  'reporter {id, name, avatar_path, updated_at} or null (she deleted her account), reported {id, name, '
  'avatar_path, updated_at, banned, reports}. Raises admin_report_unavailable, admin_only.';

revoke all on function public.admin_report(uuid) from public, anon;
grant execute on function public.admin_report(uuid) to authenticated;

create or replace function public.admin_resolve_report(p_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := public.require_admin();
  v_row public.reports;
begin
  select * into v_row from public.reports where id = p_id for update;
  if not found then
    raise exception 'admin_report_unavailable' using errcode = 'no_data_found';
  end if;
  if v_row.resolved_at is not null then
    return v_row.resolved_at;
  end if;

  update public.reports set resolved_at = now(), resolved_by = v_uid where id = p_id;
  perform public.admin_log_write('report_resolved', p_id, public.account_label(v_row.reported_id),
    jsonb_build_object('reason', v_row.reason, 'reported_id', v_row.reported_id));
  return now();
end;
$$;

comment on function public.admin_resolve_report(uuid) is
  'Marks a report done (resolved_at, resolved_by). Idempotent: returns when it was first resolved. Logged. '
  'Raises admin_report_unavailable, admin_only.';

revoke all on function public.admin_resolve_report(uuid) from public, anon;
grant execute on function public.admin_resolve_report(uuid) to authenticated;

-- --------------------------------------------------------------- overview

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
   order by w.starts_on, w.title
   limit 1;

  return jsonb_build_object(
    'members_complete', (select count(*)::int from public.accounts a join public.profiles p on p.id = a.id
                          where a.banned_at is null and p.completed_at is not null),
    'members_new_this_week', (select count(*)::int from public.accounts a
                               where a.banned_at is null and a.created_at > now() - interval '7 days'),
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
      'id', v_next.id, 'title', v_next.title, 'starts_on', v_next.starts_on, 'ends_on', v_next.ends_on,
      'location', v_next.location,
      'attendees', (select count(*)::int from public.profile_weekends pw
                     where pw.weekend_id = v_next.id and not public.is_banned(pw.profile_id))) end
  );
end;
$$;

comment on function public.admin_overview() is
  'The Orga tab''s head: members_complete, members_new_this_week (accounts of the last 7 days), '
  'members_incomplete (members still in the wizard), members_banned, reports_open, invites_active, '
  'birthdays_today and birthdays_this_week (the six days after today) as admin_birthdays() rows, '
  'next_weekend {id, title, starts_on, ends_on, location, attendees} or null. Banned members are counted '
  'only as banned. Raises admin_only.';

revoke all on function public.admin_overview() from public, anon;
grant execute on function public.admin_overview() to authenticated;
