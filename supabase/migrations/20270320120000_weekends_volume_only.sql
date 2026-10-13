-- A weekend has no title of its own (owner, 2026-10-13): it is always „Volume 1“, „Volume 2“ … — an
-- increasing number.
--
--  1. weekends.title stays as a column but is DERIVED: a trigger sets it to 'Volume ' || volume on every
--     insert and every change of the volume, and nobody can write another one. Every function that returns
--     the title (admin_weekends, admin_invites, member lists, the matching sides, export_my_data, the push
--     copy …) therefore reads „Volume N“ without being rebuilt. Existing rows are rewritten here (prod's
--     „Test“, Vol. 1, becomes „Volume 1“).
--  2. admin_save_weekend() loses its p_title parameter (the Orga only types the number).
--  3. admin_create_invite(): without a code, a code for a weekend defaults to VOLUME<n> (VOLUME1; VOLUME1-2
--     when taken). The validator is untouched: A–Z, 0–9 and "-", 4–32 characters, upper-cased, unique.

-- ------------------------------------------------------------------ title derived from volume

alter table public.weekends drop constraint if exists weekends_title_len;

create or replace function public.weekends_volume_next()
returns trigger
language plpgsql
as $$
begin
  if new.volume is null then
    perform pg_advisory_xact_lock(hashtext('public.weekends.volume'));
    select coalesce(max(w.volume), 0) + 1 into new.volume from public.weekends w;
  end if;
  new.title := 'Volume ' || new.volume;
  return new;
end;
$$;

comment on function public.weekends_volume_next() is
  'BEFORE INSERT/UPDATE OF volume on weekends: a row without a volume gets the next free number (the highest '
  'so far + 1); the title is always derived from the number: „Volume N“.';

drop trigger weekends_volume_next on public.weekends;
create trigger weekends_volume_next
  before insert or update of volume, title on public.weekends
  for each row execute function public.weekends_volume_next();

update public.weekends set title = 'Volume ' || volume where title is distinct from 'Volume ' || volume;

comment on column public.weekends.title is
  'Derived, never typed: „Volume N“ from volume (kept by the weekends_volume_next trigger).';

-- ------------------------------------------------------------------ the Orga's save

drop function public.admin_save_weekend(uuid, text, date, date, text, boolean, integer);

create function public.admin_save_weekend(
  p_id uuid,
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
  v_location text := btrim(coalesce(p_location, ''));
begin
  perform public.require_admin();
  if char_length(v_location) not between 2 and 80 then
    raise exception 'admin_weekend_location_invalid' using errcode = 'check_violation';
  end if;
  if p_starts_on is null or p_ends_on is null or p_ends_on < p_starts_on then
    raise exception 'admin_weekend_dates_invalid' using errcode = 'check_violation';
  end if;
  if p_volume is not null and p_volume < 1 then
    raise exception 'admin_weekend_volume_invalid' using errcode = 'check_violation';
  end if;
  if p_volume is not null then
    if exists (select 1 from public.weekends w
                where w.volume = p_volume and (p_id is null or w.id <> p_id)) then
      raise exception 'admin_weekend_volume_taken' using errcode = 'unique_violation';
    end if;
  end if;

  if p_id is null then
    insert into public.weekends (title, starts_on, ends_on, location, is_active, volume)
    values ('', p_starts_on, p_ends_on, v_location, coalesce(p_is_active, true), p_volume)
    returning id, volume into v_id, v_volume;
    perform public.admin_log_write('weekend_created', v_id, 'Volume ' || v_volume,
      jsonb_build_object('starts_on', p_starts_on, 'ends_on', p_ends_on,
                         'is_active', coalesce(p_is_active, true), 'volume', v_volume));
    return v_id;
  end if;

  select * into v_old from public.weekends where id = p_id for update;
  if not found then
    raise exception 'admin_weekend_unavailable' using errcode = 'no_data_found';
  end if;

  update public.weekends
     set starts_on = p_starts_on, ends_on = p_ends_on, location = v_location,
         is_active = coalesce(p_is_active, v_old.is_active),
         volume = coalesce(p_volume, v_old.volume)
   where id = p_id
   returning volume into v_volume;

  perform public.admin_log_write(
    case when v_old.is_active and not coalesce(p_is_active, v_old.is_active) then 'weekend_retired'
         when not v_old.is_active and coalesce(p_is_active, v_old.is_active) then 'weekend_restored'
         else 'weekend_updated' end,
    p_id, 'Volume ' || v_volume,
    jsonb_build_object('starts_on', p_starts_on, 'ends_on', p_ends_on,
                       'is_active', coalesce(p_is_active, v_old.is_active), 'volume', v_volume));
  return p_id;
end;
$$;

comment on function public.admin_save_weekend(uuid, date, date, text, boolean, integer) is
  'Creates a weekend (p_id null) or changes one, and returns its id. No title: it is always „Volume N“. '
  'Location trimmed, 2–80 characters; ends_on not before starts_on; p_volume its number (1 or more), null '
  'keeps the old one and, for a new weekend, takes the next free one (the highest so far + 1). Retiring '
  '(is_active false) hides it from the wizard and keeps every member''s link. Logged. Raises '
  'admin_weekend_location_invalid, admin_weekend_dates_invalid, admin_weekend_volume_invalid, '
  'admin_weekend_volume_taken, admin_weekend_unavailable, admin_only.';

revoke all on function public.admin_save_weekend(uuid, date, date, text, boolean, integer) from public, anon;
grant execute on function public.admin_save_weekend(uuid, date, date, text, boolean, integer) to authenticated;

-- ------------------------------------------------------------------ the default invite code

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
    -- A weekend's code is its Volume: VOLUME1, VOLUME1-2 when taken. Without a weekend, as before:
    -- from the label and the year.
    if v_weekend.id is not null then
      v_base := 'VOLUME' || v_weekend.volume;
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
  'unique), else for a weekend its Volume, VOLUME1 (VOLUME1-2 when taken), without a weekend a readable one '
  'from the label and the year, e.g. STILLE26. Label trimmed, ≤ 80 (the weekend''s „Volume N“ when blank and '
  'a weekend is given); max_uses 1–1000; expires_at in the future or null. Logged. Raises '
  'admin_invite_label_too_long, admin_invite_max_uses_invalid, admin_invite_expiry_past, '
  'admin_weekend_unavailable, admin_invite_code_invalid, admin_invite_code_taken, admin_only.';

revoke all on function public.admin_create_invite(text, integer, timestamptz, uuid, text) from public, anon;
grant execute on function public.admin_create_invite(text, integer, timestamptz, uuid, text) to authenticated;
