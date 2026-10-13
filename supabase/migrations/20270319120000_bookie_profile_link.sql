-- Bookie: the real profile link is https://links.bookietheapp.de/profile/<name> (Nina, 2026-10-13), not a
-- page of bookie.de. 1.10.0 refused it.
--
-- Stored form: the bare name, as Fable, READO, TikTok and Instagram are stored (the profile link is built when
-- it is shown, so the address pattern lives in one place and a name can be copied into another field).
-- normalise_bookie accepts
--   * a bare name ("anna96", "@anna96"): 1-40 of letters, digits, ".", "_" and "-", case as typed;
--   * links.bookietheapp.de/profile/<name> with or without https://, www., a trailing slash, query or fragment;
--   * an old bookie.de link (1.10.0 stored those as the link; https:// added, fragment cut, at most 200
--     characters), which stays as it is: the constraint keeps accepting that form, so no row has to be migrated.
-- Nothing else changes (set_handles, member_handles, admin_member, export_my_data pass the value through).

alter table public.profile_handles drop constraint profile_handles_bookie_shape;
alter table public.profile_handles add constraint profile_handles_bookie_shape check (
  bookie is null or (
    char_length(bookie) <= 200
    and (bookie ~ '^[A-Za-z0-9._-]{1,40}$'
         or bookie ~* '^https://([a-z0-9-]+\.)*bookie\.de/[^/?#[:space:]]\S*$')));

create or replace function public.normalise_bookie(p_input text)
returns text
language plpgsql
immutable
set search_path = public, pg_catalog
as $$
declare
  v    text := btrim(coalesce(p_input, ''));
  v_l  text;
  v_n  text;
begin
  -- an old bookie.de link stays a link
  v_l := regexp_replace(regexp_replace(v, '#.*$', ''), '^(https?://)?', 'https://', 'i');
  if char_length(v_l) <= 200 and v_l ~* '^https://([a-z0-9-]+\.)*bookie\.de/[^/?#[:space:]]\S*$' then
    return v_l;
  end if;

  v_n := regexp_replace(v, '^(https?://)?(www\.)?links\.bookietheapp\.de/profile/', '', 'i');
  v_n := regexp_replace(v_n, '[/?#].*$', '');
  v_n := regexp_replace(v_n, '^@+', '');
  if v_n !~ '^[A-Za-z0-9._-]{1,40}$' or v_n ~* '^(www\.)?(links\.bookietheapp|bookie)\.de$' then
    return null;
  end if;
  return v_n;
end;
$$;

comment on function public.normalise_bookie(text) is
  'A Bookie name as typed or pasted ("anna96", "@anna96", "https://links.bookietheapp.de/profile/anna96") as the bare '
  'name, or an old bookie.de link as the https link; null for anything else. web/app/data/more.ts mirrors it.';

comment on table public.profile_handles is
  'Her external links: Instagram, TikTok, READO and Bookie as a bare name (normalised by normalise_*; an old Bookie '
  'row may still hold a bookie.de link), Fable as the bare slug of her fable.co/fabler/<slug> profile, Goodreads as '
  'the link to her profile (as given, trimmed, goodreads_problem(), a legacy name stays as it was). Shown only to '
  'members she is connected with (member_handles) and to the Orga (admin_member); never on the map, never in '
  'member_profile(). No grant: written by set_handles(), read through member_handles().';
