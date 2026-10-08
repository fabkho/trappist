-- The Orga manages the profile's choices (owner's test round 2, 2026-10-07).
--
-- Genres, drinks and hobbies were fixed lists: keys checked by constraints
-- (profiles_genres_known, profiles_drinks_known, profiles_hobbies_known) and
-- labels in the web copy. Nina now adds, renames, orders and removes them in
-- the app (Orga → Profil-Auswahl). The lists live in one table:
--
--   profile_options (id, kind, key, label, position, retired_at)
--
-- kind     genre | drink | hobby
-- key      the stable slug profiles store (profiles.genres/drinks/hobbies
--          keep arrays of keys); made from the first label, never changed
-- label    what every screen shows; renaming it renames it on every profile
-- position the order the wizard and Profil bearbeiten offer them in
-- retired  removed by the Orga: no longer offered, but it stays on the
--          profiles that have it (shown with its label), and matching keeps
--          counting it. A row is never deleted: a key that ever existed keeps
--          its label.
--
-- "andere" (her own word, genre_other/drink_other/hobby_other) is no option:
-- it is always offered, last, and works as before.
--
-- Seeded with the lists as they were (same keys, same labels, same order), so
-- every existing profile keeps working.
--
-- Everyone signed in reads the table (RLS); nobody writes it directly. Admins
-- write through the functions below, which refuse anybody else (require_admin)
-- and each write one line to the Protokoll:
--
--   admin_profile_options()                 all options with how many profiles have each
--   admin_add_profile_option(kind, label)   option_added
--   admin_rename_profile_option(id, label)  option_renamed (detail: from)
--   admin_move_profile_option(id, step)     options_reordered (one line per kind and
--                                           admin while she keeps ordering: the last
--                                           line is moved on instead of a new one)
--   admin_retire_profile_option(id)         option_retired (detail: members)
--   admin_restore_profile_option(id)        option_restored
--
-- The profile's check: a key she adds must be an offered option of its kind
-- (or andere); a key she already had may stay even once it is retired. The
-- refusals keep the old constraint names, so the app's sentences stay.
--
-- Refusals of the admin functions are keys (option_*), worded by
-- web/app/data/options.ts.

-- --------------------------------------------------------------- the table

create table public.profile_options (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null,
  key        text not null,
  label      text not null,
  position   integer not null,
  retired_at timestamptz,
  created_at timestamptz not null default now(),
  constraint profile_options_kind_known check (kind in ('genre', 'drink', 'hobby')),
  constraint profile_options_key_shape check (key ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(key) <= 60),
  constraint profile_options_key_not_andere check (key <> 'andere'),
  constraint profile_options_label_len check (label = btrim(label) and char_length(label) between 1 and 40),
  constraint profile_options_key_unique unique (kind, key)
);

comment on table public.profile_options is
  'The choices a profile offers (genres, drinks, hobbies), managed by the Orga. key is what profiles store and '
  'never changes; label is what screens show; position is the order offered; retired_at: removed by the Orga, no '
  'longer offered but kept on the profiles that have it (and counted by matching). Rows are never deleted. '
  '"andere" is no row: always offered, last.';

-- Keys and kinds are immutable: profiles hold the keys.
create or replace function public.profile_options_keep_key()
returns trigger
language plpgsql
set search_path = public, pg_catalog
as $$
begin
  if new.key is distinct from old.key or new.kind is distinct from old.kind then
    raise exception 'option_key_fixed' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger profile_options_keep_key
  before update on public.profile_options
  for each row execute function public.profile_options_keep_key();

alter table public.profile_options enable row level security;

revoke all on public.profile_options from anon, authenticated;
grant select on public.profile_options to authenticated;

create policy profile_options_read on public.profile_options
  for select to authenticated using (true);

-- The lists as they were (supabase/migrations/20261020120000_profile_genres.sql,
-- 20270105120000_profile_more.sql; labels from web/app/copy/genres.ts and more.ts).
insert into public.profile_options (kind, key, label, position) values
  ('genre', 'literarische-fiktion', 'Literarische Fiktion', 1),
  ('genre', 'klassiker', 'Klassiker', 2),
  ('genre', 'krimi-thriller', 'Krimi & Thriller', 3),
  ('genre', 'fantasy-sf', 'Fantasy & Science-Fiction', 4),
  ('genre', 'romance', 'Romance', 5),
  ('genre', 'historischer-roman', 'Historischer Roman', 6),
  ('genre', 'sachbuch', 'Sachbuch', 7),
  ('genre', 'biografie-memoir', 'Biografie & Memoir', 8),
  ('genre', 'lyrik', 'Lyrik', 9),
  ('genre', 'young-adult', 'Young Adult', 10),
  ('drink', 'kaffee', 'Kaffee', 1),
  ('drink', 'matcha', 'Matcha', 2),
  ('drink', 'tee', 'Tee', 3),
  ('drink', 'red-bull', 'Red Bull', 4),
  ('hobby', 'laufen', 'Laufen', 1),
  ('hobby', 'yoga', 'Yoga', 2),
  ('hobby', 'wandern', 'Wandern', 3),
  ('hobby', 'radfahren', 'Radfahren', 4),
  ('hobby', 'schwimmen', 'Schwimmen', 5),
  ('hobby', 'kochen', 'Kochen', 6),
  ('hobby', 'backen', 'Backen', 7),
  ('hobby', 'reisen', 'Reisen', 8),
  ('hobby', 'handarbeit', 'Handarbeit', 9),
  ('hobby', 'musik', 'Musik', 10),
  ('hobby', 'fotografie', 'Fotografie', 11),
  ('hobby', 'garten', 'Garten', 12),
  ('hobby', 'malen', 'Malen', 13),
  ('hobby', 'tanzen', 'Tanzen', 14);

-- ------------------------------------------------------ the profile's check

alter table public.profiles
  drop constraint profiles_genres_known,
  drop constraint profiles_drinks_known,
  drop constraint profiles_hobbies_known;

-- Every key of p_new that is not in p_old must be an offered option of p_kind
-- (or andere); a key she already had may stay, retired or not.
create or replace function public.profile_option_keys_ok(p_kind text, p_new text[], p_old text[])
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select not exists (
    select 1
      from unnest(coalesce(p_new, '{}')) as n(k)
     where n.k <> 'andere'
       and not (n.k = any(coalesce(p_old, '{}')))
       and not exists (select 1 from public.profile_options o
                        where o.kind = p_kind and o.key = n.k and o.retired_at is null));
$$;

comment on function public.profile_option_keys_ok(text, text[], text[]) is
  'Whether every key p_new adds to p_old is an offered (not retired) option of p_kind, or andere. For '
  'profiles_options_known.';

revoke all on function public.profile_option_keys_ok(text, text[], text[]) from public, anon, authenticated;

-- After profiles_prepare (triggers fire by name), so the lists are already
-- cleaned. Raises with the old constraint names, which the app words.
create or replace function public.profiles_options_known()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  old_genres  text[];
  old_drinks  text[];
  old_hobbies text[];
begin
  if tg_op = 'UPDATE' then
    old_genres := old.genres;
    old_drinks := old.drinks;
    old_hobbies := old.hobbies;
  end if;
  if not public.profile_option_keys_ok('genre', new.genres, old_genres) then
    raise exception 'new row for relation "profiles" violates check constraint "profiles_genres_known"'
      using errcode = 'check_violation', constraint = 'profiles_genres_known';
  end if;
  if not public.profile_option_keys_ok('drink', new.drinks, old_drinks) then
    raise exception 'new row for relation "profiles" violates check constraint "profiles_drinks_known"'
      using errcode = 'check_violation', constraint = 'profiles_drinks_known';
  end if;
  if not public.profile_option_keys_ok('hobby', new.hobbies, old_hobbies) then
    raise exception 'new row for relation "profiles" violates check constraint "profiles_hobbies_known"'
      using errcode = 'check_violation', constraint = 'profiles_hobbies_known';
  end if;
  return new;
end;
$$;

revoke all on function public.profiles_options_known() from public, anon, authenticated;

create trigger profiles_qq_options_known
  before insert or update of genres, drinks, hobbies on public.profiles
  for each row execute function public.profiles_options_known();

comment on column public.profiles.genres is
  'Favourite genres: one to three distinct keys of profile_options (kind genre) or andere; a key she adds must be '
  'offered, one she has may stay once retired. Null until she has chosen.';
comment on column public.profiles.drinks is
  'Drink der Wahl: up to three keys of profile_options (kind drink) or andere; drink_other is her own word for '
  'andere.';
comment on column public.profiles.hobbies is
  'Hobbys: up to five keys of profile_options (kind hobby) or andere; hobby_other is her own word for andere.';

-- ------------------------------------------------------------------ the log

alter table public.admin_log drop constraint admin_log_action_known;
alter table public.admin_log add constraint admin_log_action_known check (action in (
  'weekend_created', 'weekend_updated', 'weekend_retired', 'weekend_restored',
  'invite_created', 'invite_revoked',
  'member_banned', 'member_unbanned',
  'report_resolved',
  'profile_hidden', 'profile_shown',
  'member_weekend_added', 'member_weekend_removed',
  'option_added', 'option_renamed', 'options_reordered', 'option_retired', 'option_restored'));

-- ------------------------------------------------------- the Orga's side

-- How many profiles have a key of a kind.
create or replace function public.profile_option_members(p_kind text, p_key text)
returns integer
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select count(*)::integer
    from public.profiles p
   where p_key = any(case p_kind when 'genre' then p.genres when 'drink' then p.drinks else p.hobbies end);
$$;

revoke all on function public.profile_option_members(text, text) from public, anon, authenticated;

create or replace function public.admin_profile_options()
returns table (
  id         uuid,
  kind       text,
  key        text,
  label      text,
  "position" integer,
  retired_at timestamptz,
  members    integer
)
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
begin
  perform public.require_admin();
  return query
    select o.id, o.kind, o.key, o.label, o.position, o.retired_at, public.profile_option_members(o.kind, o.key)
      from public.profile_options o
     order by o.kind, o.retired_at is not null, o.position, o.label;
end;
$$;

comment on function public.admin_profile_options() is
  'Every profile option, offered ones first in their order, with members: how many profiles have it. Raises '
  'admin_only.';

revoke all on function public.admin_profile_options() from public, anon;
grant execute on function public.admin_profile_options() to authenticated;

-- "Krimi & Thriller" → krimi-thriller; ä ö ü ß as ae oe ue ss; other letters
-- lose their accents where they can.
create or replace function public.profile_option_slug(p_label text)
returns text
language sql
immutable
set search_path = public, pg_catalog
as $$
  select coalesce(nullif(left(btrim(regexp_replace(
           translate(replace(replace(replace(replace(lower(p_label), 'ä', 'ae'), 'ö', 'oe'), 'ü', 'ue'), 'ß', 'ss'),
                     'àáâãåèéêëìíîïòóôõøùúûýÿñç', 'aaaaaeeeeiiiiooooouuuyync'),
           '[^a-z0-9]+', '-', 'g'), '-'), 50), ''), 'option');
$$;

revoke all on function public.profile_option_slug(text) from public, anon, authenticated;

-- A label as stored: trimmed, inner runs of blanks as one. Refuses an empty or
-- too long one, and one an offered option of the kind already has (or Andere).
create or replace function public.profile_option_label(p_kind text, p_label text, p_except uuid)
returns text
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v text := btrim(regexp_replace(coalesce(p_label, ''), '\s+', ' ', 'g'));
begin
  if v = '' then
    raise exception 'option_label_missing' using errcode = 'check_violation';
  end if;
  if char_length(v) > 40 then
    raise exception 'option_label_too_long' using errcode = 'check_violation';
  end if;
  if lower(v) = 'andere'
     or exists (select 1 from public.profile_options o
                 where o.kind = p_kind and o.retired_at is null and lower(o.label) = lower(v)
                   and o.id is distinct from p_except) then
    raise exception 'option_label_taken' using errcode = 'unique_violation';
  end if;
  return v;
end;
$$;

revoke all on function public.profile_option_label(text, text, uuid) from public, anon, authenticated;

create or replace function public.admin_add_profile_option(p_kind text, p_label text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_label text;
  v_base  text;
  v_key   text;
  v_n     integer := 1;
  v_id    uuid;
begin
  perform public.require_admin();
  if p_kind is null or p_kind not in ('genre', 'drink', 'hobby') then
    raise exception 'option_kind_unknown' using errcode = 'check_violation';
  end if;
  v_label := public.profile_option_label(p_kind, p_label, null);
  -- Two admins adding at once must not race for a key or a position.
  perform pg_advisory_xact_lock(hashtext('profile_options:' || p_kind));
  v_base := public.profile_option_slug(v_label);
  if v_base = 'andere' then
    v_base := 'andere-option';
  end if;
  v_key := v_base;
  -- A key that ever existed (retired too) is never given again.
  while exists (select 1 from public.profile_options o where o.kind = p_kind and o.key = v_key) loop
    v_n := v_n + 1;
    v_key := v_base || '-' || v_n;
  end loop;

  insert into public.profile_options (kind, key, label, position)
  values (p_kind, v_key, v_label,
          coalesce((select max(o.position) from public.profile_options o where o.kind = p_kind), 0) + 1)
  returning id into v_id;

  perform public.admin_log_write('option_added', v_id, v_label, jsonb_build_object('kind', p_kind, 'key', v_key));
  return v_id;
end;
$$;

comment on function public.admin_add_profile_option(text, text) is
  'Adds an option of p_kind (genre, drink, hobby) at the end of the offered ones; its key is made from the label '
  'and never reused. Logs option_added. Raises admin_only, option_kind_unknown, option_label_missing, '
  'option_label_too_long, option_label_taken.';

revoke all on function public.admin_add_profile_option(text, text) from public, anon;
grant execute on function public.admin_add_profile_option(text, text) to authenticated;

create or replace function public.admin_rename_profile_option(p_id uuid, p_label text)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_row   public.profile_options;
  v_label text;
begin
  perform public.require_admin();
  select * into v_row from public.profile_options o where o.id = p_id for update;
  if not found then
    raise exception 'option_not_found' using errcode = 'no_data_found';
  end if;
  v_label := public.profile_option_label(v_row.kind, p_label, p_id);
  if v_label = v_row.label then
    return;
  end if;
  update public.profile_options set label = v_label where id = p_id;
  perform public.admin_log_write('option_renamed', p_id, v_label,
    jsonb_build_object('kind', v_row.kind, 'from', v_row.label));
end;
$$;

comment on function public.admin_rename_profile_option(uuid, text) is
  'Renames an option (its key stays): every profile that has it shows the new label. Logs option_renamed (detail: '
  'from). Raises admin_only, option_not_found, option_label_missing, option_label_too_long, option_label_taken.';

revoke all on function public.admin_rename_profile_option(uuid, text) from public, anon;
grant execute on function public.admin_rename_profile_option(uuid, text) to authenticated;

-- Moves an offered option one place up (p_step -1) or down (+1) among the
-- offered ones of its kind. At the edge nothing moves.
create or replace function public.admin_move_profile_option(p_id uuid, p_step integer)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_row   public.profile_options;
  v_other public.profile_options;
  v_ids   uuid[];
  v_last  public.admin_log;
begin
  perform public.require_admin();
  if p_step is null or p_step not in (-1, 1) then
    raise exception 'option_step_invalid' using errcode = 'check_violation';
  end if;
  select * into v_row from public.profile_options o where o.id = p_id;
  if not found then
    raise exception 'option_not_found' using errcode = 'no_data_found';
  end if;
  if v_row.retired_at is not null then
    raise exception 'option_retired' using errcode = 'check_violation';
  end if;
  perform pg_advisory_xact_lock(hashtext('profile_options:' || v_row.kind));

  -- Positions 1..n in the order shown, then the two swap.
  select array_agg(o.id order by o.position, o.label) into v_ids
    from public.profile_options o where o.kind = v_row.kind and o.retired_at is null;
  update public.profile_options o set position = s.i
    from unnest(v_ids) with ordinality as s(id, i) where o.id = s.id;
  select * into v_row from public.profile_options o where o.id = p_id;
  select * into v_other from public.profile_options o
   where o.kind = v_row.kind and o.retired_at is null and o.position = v_row.position + p_step;
  if not found then
    return;
  end if;
  update public.profile_options set position = v_other.position where id = v_row.id;
  update public.profile_options set position = v_row.position where id = v_other.id;

  -- One line while she keeps ordering the same list: her last line moves on.
  select * into v_last from public.admin_log l order by l.at desc, l.id desc limit 1;
  if found and v_last.action = 'options_reordered' and v_last.actor_id = auth.uid()
     and v_last.detail ->> 'kind' = v_row.kind and v_last.at > clock_timestamp() - interval '10 minutes' then
    update public.admin_log set at = clock_timestamp() where id = v_last.id;
  else
    perform public.admin_log_write('options_reordered', null, null, jsonb_build_object('kind', v_row.kind));
  end if;
end;
$$;

comment on function public.admin_move_profile_option(uuid, integer) is
  'Moves an offered option one place up (-1) or down (1) among the offered ones of its kind; at the edge nothing '
  'moves. Logs options_reordered (detail: kind), once while the same admin keeps ordering the same list. Raises '
  'admin_only, option_not_found, option_retired, option_step_invalid.';

revoke all on function public.admin_move_profile_option(uuid, integer) from public, anon;
grant execute on function public.admin_move_profile_option(uuid, integer) to authenticated;

create or replace function public.admin_retire_profile_option(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_row public.profile_options;
begin
  perform public.require_admin();
  select * into v_row from public.profile_options o where o.id = p_id for update;
  if not found then
    raise exception 'option_not_found' using errcode = 'no_data_found';
  end if;
  if v_row.retired_at is not null then
    return;
  end if;
  update public.profile_options set retired_at = now() where id = p_id;
  perform public.admin_log_write('option_retired', p_id, v_row.label,
    jsonb_build_object('kind', v_row.kind, 'members', public.profile_option_members(v_row.kind, v_row.key)));
end;
$$;

comment on function public.admin_retire_profile_option(uuid) is
  'Removes an option from what is offered; the profiles that have it keep it (with its label), matching keeps '
  'counting it, and the row stays. Logs option_retired (detail: members, how many had it). Raises admin_only, '
  'option_not_found.';

revoke all on function public.admin_retire_profile_option(uuid) from public, anon;
grant execute on function public.admin_retire_profile_option(uuid) to authenticated;

create or replace function public.admin_restore_profile_option(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_row public.profile_options;
begin
  perform public.require_admin();
  select * into v_row from public.profile_options o where o.id = p_id for update;
  if not found then
    raise exception 'option_not_found' using errcode = 'no_data_found';
  end if;
  if v_row.retired_at is null then
    return;
  end if;
  -- An offered option has taken its label meanwhile: rename one first.
  perform public.profile_option_label(v_row.kind, v_row.label, p_id);
  perform pg_advisory_xact_lock(hashtext('profile_options:' || v_row.kind));
  update public.profile_options
     set retired_at = null,
         position = coalesce((select max(o.position) from public.profile_options o
                               where o.kind = v_row.kind and o.retired_at is null), 0) + 1
   where id = p_id;
  perform public.admin_log_write('option_restored', p_id, v_row.label, jsonb_build_object('kind', v_row.kind));
end;
$$;

comment on function public.admin_restore_profile_option(uuid) is
  'Offers a retired option again, at the end of its list. Logs option_restored. Raises admin_only, '
  'option_not_found, option_label_taken (an offered option has its label).';

revoke all on function public.admin_restore_profile_option(uuid) from public, anon;
grant execute on function public.admin_restore_profile_option(uuid) to authenticated;

comment on function public.admin_log_entries(integer, timestamptz) is
  'The Protokoll, newest first: lines older than p_before (null: the newest), at most p_limit (default 50, '
  '1–200). actor_name is her name (or address) now, else as it was. Actions: weekend_created, '
  'weekend_updated, weekend_retired, weekend_restored, invite_created, invite_revoked, member_banned, '
  'member_unbanned, report_resolved, profile_hidden, profile_shown, member_weekend_added, '
  'member_weekend_removed, option_added, option_renamed, options_reordered, option_retired, option_restored. '
  'Raises admin_only.';
