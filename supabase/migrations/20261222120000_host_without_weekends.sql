-- The host needs no weekends (spec 4.2, 4.6).
--
-- Nina is the host (accounts.is_host) and hosts every weekend, so she never
-- picks one. For her alone, "at least one weekend" stops being required:
--
--   * profile_missing() does not name `weekends` for her, so complete_profile()
--     (which asks profile_missing and nothing else) completes her profile
--     without one;
--   * set_weekends() lets her clear her selection once complete;
--   * the deferred constraint trigger profile_weekends_keep_minimum lets her
--     remove her last link directly.
--
-- Everyone else is unchanged. Links she made before stay in the table (the app
-- shows "Bei allen Wochenenden dabei, als Gastgeberin" instead of them); the
-- map filter matches her under every weekend (app side, from map_members'
-- is_host). map_members(), member_profile() and admin_member() already carry
-- is_host, so no read changes here.
--
-- The exemption follows the flag, not a past state: should the host hand the
-- role over (README "Making the host"), her profile stays complete (a complete
-- profile is never taken back), and the next edit of her weekends asks for one
-- again, like for every member.
--
-- Each function below is the latest definition (profile_missing from the birth
-- date migration, set_weekends and profile_weekends_keep_minimum from the
-- completion migration) with only the host exemption added.

-- The one question, asked the same way everywhere below.
create or replace function public.is_host_account(p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select exists (select 1 from public.accounts a where a.id = p_id and a.is_host);
$$;

comment on function public.is_host_account(uuid) is
  'Whether p_id is the host (accounts.is_host): she needs no weekend. For the profile rules below; a '
  'public fact (members see "Gastgeberin" wherever they see her), so set_weekends (security invoker) may ask.';

revoke all on function public.is_host_account(uuid) from public, anon;
grant execute on function public.is_host_account(uuid) to authenticated;

-- ------------------------------------------------------------ profile_missing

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
              and not public.is_host_account(p.id)
         then 'weekends' end,
    case when not exists (select 1 from public.books b where b.profile_id = p.id and b.kind = 'top')
         then 'top_books' end
  ], null)
  from public.profiles p
  where p.id = p_id;
$$;

comment on function public.profile_missing(uuid) is
  'Keys of the required fields a profile still lacks: name, birth_date, city, genres, genre_other, '
  'weekends (never for the host, who is at every weekend), top_books. Empty when complete enough to be '
  'completed; null when there is no such profile.';

revoke all on function public.profile_missing(uuid) from public, anon, authenticated;

-- --------------------------------------------------------------- set_weekends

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
  -- weekend she keeps counts too. Raising rolls the delete back. The host is
  -- at every weekend and needs none.
  if not exists (select 1 from public.profile_weekends where profile_id = v_uid)
     and exists (select 1 from public.profiles where id = v_uid and completed_at is not null)
     and not public.is_host_account(v_uid) then
    raise exception 'weekends_required' using errcode = 'check_violation';
  end if;
end;
$$;

comment on function public.set_weekends(uuid[]) is
  'Replaces the caller''s active-weekend selection with p_ids (all must be active). Links to retired '
  'weekends stay. Atomic; refuses to leave a complete profile without any weekend, except the host''s.';

revoke all on function public.set_weekends(uuid[]) from public, anon;
grant execute on function public.set_weekends(uuid[]) to authenticated;

-- ------------------------------------------------ profile_weekends_keep_minimum

create or replace function public.profile_weekends_keep_minimum()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if exists (select 1 from public.weekends where id = old.weekend_id)
     and exists (select 1 from public.profiles where id = old.profile_id and completed_at is not null)
     and not exists (select 1 from public.profile_weekends where profile_id = old.profile_id)
     and not public.is_host_account(old.profile_id) then
    raise exception 'weekends_required' using errcode = 'check_violation';
  end if;
  return null;
end;
$$;
