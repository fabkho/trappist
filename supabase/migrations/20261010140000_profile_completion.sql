-- When a profile counts as complete, and who says so (spec 4.1 U5, 4.2; #5, #8).
--
-- `completed_at` unlocks the map and the inbox, and other members only ever see
-- complete profiles (the gate migration). So it is set here, by a function that
-- checks the required fields itself, and nowhere else: the column-level update
-- grant from the fields migration already leaves it out of a member's reach.
--
-- Required (spec 4.2): name, birth year, a city with its coordinates, a genre
-- (and her own wording when it is "andere"), at least one weekend, at least one
-- favourite book. Photo, the books she could not stand and the bio are optional.
--
-- Once complete, a profile stays complete. Editing later goes through the same
-- setters as the wizard, and they refuse to take a complete profile below the
-- minimum rather than quietly locking the member out of her own map again:
--   * the required profile columns cannot be emptied (profiles_keep_minimum);
--   * set_books refuses an empty favourites list (books migration);
--   * set_weekends refuses an empty selection;
--   * and direct deletes on books / profile_weekends that would leave nothing
--     are refused at commit (deferred constraint triggers), so the rule holds
--     for any client, not just the RPCs.

-- --------------------------------------------------------------- the minimum

-- The one list of what is missing, shared by complete_profile() and nobody
-- else's guesswork. Keys are stable: the web data layer turns them into German.
create or replace function public.profile_missing(p_id uuid)
returns text[]
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select array_remove(array[
    case when p.name is null then 'name' end,
    case when p.birth_year is null then 'birth_year' end,
    case when p.city is null or p.lat is null or p.lng is null then 'city' end,
    case when p.genre is null then 'genre' end,
    case when p.genre = 'andere' and p.genre_other is null then 'genre_other' end,
    case when not exists (select 1 from public.profile_weekends w where w.profile_id = p.id)
         then 'weekends' end,
    case when not exists (select 1 from public.books b where b.profile_id = p.id and b.kind = 'top')
         then 'top_books' end
  ], null)
  from public.profiles p
  where p.id = p_id;
$$;

comment on function public.profile_missing(uuid) is
  'Keys of the required fields a profile still lacks: name, birth_year, city, genre, genre_other, '
  'weekends, top_books. Empty when complete enough to be completed; null when there is no such profile.';

revoke all on function public.profile_missing(uuid) from public, anon, authenticated;

-- ------------------------------------------------------------ complete_profile

create or replace function public.complete_profile()
returns timestamptz
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_missing text[];
  v_completed timestamptz;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  -- Locked so a concurrent edit cannot slip between the check and the stamp.
  select completed_at into v_completed from public.profiles where id = v_uid for update;
  if not found then
    raise exception 'profile_missing' using errcode = 'no_data_found';
  end if;

  v_missing := public.profile_missing(v_uid);
  if cardinality(v_missing) > 0 then
    -- One key, then what is missing after the colon, e.g.
    -- "profile_incomplete: birth_year, top_books".
    raise exception 'profile_incomplete: %', array_to_string(v_missing, ', ')
      using errcode = 'check_violation';
  end if;

  -- Idempotent: finishing twice keeps the first moment.
  if v_completed is null then
    update public.profiles set completed_at = now() where id = v_uid
    returning completed_at into v_completed;
  end if;

  return v_completed;
end;
$$;

comment on function public.complete_profile() is
  'Marks the caller''s profile complete once every required field is there, and returns when. '
  'Raises "profile_incomplete: <keys>" otherwise. The only way completed_at is ever set.';

revoke all on function public.complete_profile() from public, anon;
grant execute on function public.complete_profile() to authenticated;

-- ---------------------------------------------------------------- set_weekends

-- Replaces the member's selection with exactly `p_ids`, as far as the catalogue
-- still offers it. Links to retired weekends are left alone: the picker does not
-- show them, so a member could not have meant to drop them, and the weekends
-- migration promises that retiring one leaves existing links intact.
--
-- Security invoker: the profile_weekends policies still decide what she may
-- touch, and the weekends policy hides retired weekends from her, which is
-- exactly the line drawn here.
create or replace function public.set_weekends(p_ids uuid[])
returns void
language plpgsql
security invoker
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_ids uuid[] := coalesce(p_ids, '{}');
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  if exists (
    select 1 from unnest(v_ids) as picked(id)
    where not exists (select 1 from public.weekends w where w.id = picked.id and w.is_active)
  ) then
    raise exception 'weekend_unavailable' using errcode = 'check_violation';
  end if;

  delete from public.profile_weekends pw
  using public.weekends w
  where pw.profile_id = v_uid
    and w.id = pw.weekend_id
    and w.is_active
    and pw.weekend_id <> all (v_ids);

  insert into public.profile_weekends (profile_id, weekend_id)
  select distinct v_uid, picked.id from unnest(v_ids) as picked(id)
  on conflict do nothing;

  -- Checked after the writes rather than from the argument, because a retired
  -- weekend she keeps counts too. Raising rolls the delete back.
  if not exists (select 1 from public.profile_weekends where profile_id = v_uid)
     and exists (select 1 from public.profiles where id = v_uid and completed_at is not null) then
    raise exception 'weekends_required' using errcode = 'check_violation';
  end if;
end;
$$;

comment on function public.set_weekends(uuid[]) is
  'Replaces the caller''s active-weekend selection with p_ids (all must be active). Links to retired '
  'weekends stay. Atomic; refuses to leave a complete profile without any weekend.';

revoke all on function public.set_weekends(uuid[]) from public, anon;
grant execute on function public.set_weekends(uuid[]) to authenticated;

-- --------------------------------------------- keeping a complete profile whole

create or replace function public.profiles_keep_minimum()
returns trigger
language plpgsql
set search_path = public, pg_catalog
as $$
begin
  if old.completed_at is not null and new.completed_at is not null
     and (new.name is null or new.birth_year is null or new.city is null or new.genre is null) then
    raise exception 'profile_field_required' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

-- Named to run after profiles_prepare (triggers fire in name order), so a
-- blank that the prepare trigger turned into null is caught too.
create trigger profiles_zz_keep_minimum
  before update on public.profiles
  for each row execute function public.profiles_keep_minimum();

-- Deferred to the end of the transaction, so replacing a list (delete, then
-- insert) is judged on the result rather than on the moment in between. A
-- profile that is gone (account deletion cascades) has nothing left to keep,
-- and a link that went because its weekend was deleted outright is the
-- organizer's doing, not the member's: neither is refused.
create or replace function public.books_keep_minimum()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if old.kind = 'top'
     and exists (select 1 from public.profiles where id = old.profile_id and completed_at is not null)
     and not exists (select 1 from public.books where profile_id = old.profile_id and kind = 'top') then
    raise exception 'top_books_required' using errcode = 'check_violation';
  end if;
  return null;
end;
$$;

create constraint trigger books_keep_minimum
  after delete or update of kind, profile_id on public.books
  deferrable initially deferred
  for each row execute function public.books_keep_minimum();

create or replace function public.profile_weekends_keep_minimum()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if exists (select 1 from public.weekends where id = old.weekend_id)
     and exists (select 1 from public.profiles where id = old.profile_id and completed_at is not null)
     and not exists (select 1 from public.profile_weekends where profile_id = old.profile_id) then
    raise exception 'weekends_required' using errcode = 'check_violation';
  end if;
  return null;
end;
$$;

create constraint trigger profile_weekends_keep_minimum
  after delete on public.profile_weekends
  deferrable initially deferred
  for each row execute function public.profile_weekends_keep_minimum();

-- --------------------------------------------------------------- privileges

-- The weekends migration granted what a member needs; the defaults had already
-- granted the rest (update, truncate, …) to everyone, visitors included. A link
-- is all key, so it is never updated, and nobody truncates it.
revoke all on public.profile_weekends from anon;
revoke update, truncate, references, trigger on public.profile_weekends from authenticated;

comment on column public.profiles.completed_at is
  'Set by complete_profile() once the required fields are there, never by a client (no update grant). '
  'Map and Inbox stay locked until then, and other members see only complete profiles (spec 4.1 U5).';
