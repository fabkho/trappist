-- The profile gate, in the database (spec 4.1 U5; #5: "enforced by the
-- database too, not only by navigation").
--
-- Until her profile is complete a member is still getting in: she reads her
-- own profile, books and weekend links, and nothing of anybody else. Once
-- complete she reads every complete member. A profile that is not complete is
-- invisible to everyone but its owner, so a half-filled wizard never shows up
-- on somebody's map. Admins keep reading everything through their `*_admin_all`
-- policies.
--
-- `accounts` is untouched: it was owner-and-admin only already.

-- Security definer, because the policies below ask about profiles from inside
-- the profiles policy: through RLS that question would recurse. It answers one
-- yes/no about a profile and reveals nothing else.
create or replace function public.profile_is_complete(p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select exists (select 1 from public.profiles where id = p_id and completed_at is not null);
$$;

comment on function public.profile_is_complete(uuid) is
  'Whether the profile exists and is complete. For the gate policies on profiles, books and profile_weekends.';

revoke all on function public.profile_is_complete(uuid) from public, anon;
grant execute on function public.profile_is_complete(uuid) to authenticated;

-- `(select …)` around the viewer's half makes Postgres evaluate it once per
-- query instead of once per row.

drop policy profiles_select_authenticated on public.profiles;

create policy profiles_select_gated on public.profiles
  for select to authenticated using (
    id = auth.uid()
    or (completed_at is not null and (select public.profile_is_complete(auth.uid())))
  );

drop policy books_select_own on public.books;

create policy books_select_gated on public.books
  for select to authenticated using (
    profile_id = auth.uid()
    or (public.profile_is_complete(profile_id) and (select public.profile_is_complete(auth.uid())))
  );

drop policy profile_weekends_select_authenticated on public.profile_weekends;

create policy profile_weekends_select_gated on public.profile_weekends
  for select to authenticated using (
    profile_id = auth.uid()
    or (public.profile_is_complete(profile_id) and (select public.profile_is_complete(auth.uid())))
  );
