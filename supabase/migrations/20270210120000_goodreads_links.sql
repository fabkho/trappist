-- Goodreads / READO as a link (owner's test round 2, 2026-10-07).
--
-- The field "Goodreads oder READO" took a name (1–40 characters) and the
-- profile showed it as plain text. A member's Goodreads profile URL carries a
-- numeric id (goodreads.com/user/show/12345678-lena), so no link can be made
-- from a name: the field now takes either her name there, as before, or the
-- link to her profile, which the app shows as a link (new tab).
--
-- A link is stored as she gave it (trimmed). It must lead to Goodreads or
-- READO and nowhere else: what another member taps on her profile opens there
-- and only there. A value counts as a link when it starts with http(s):// or
-- with the host itself ("goodreads.com/…", "www.goodreads.com/…",
-- "reado.app/…"); then it is
--
--   (https?://)?(www.|m.)?(goodreads.com|reado.app)(/<anything but blanks>)?
--
-- and at most 200 characters (goodreads_link_invalid). Anything else is a
-- name, at most 40 characters as before (goodreads_too_long).
-- web/app/data/more.ts mirrors it (goodreadsProblem, goodreadsLink).

create or replace function public.goodreads_problem(p_value text)
returns text
language sql
immutable
set search_path = public, pg_catalog
as $$
  select case
    when p_value is null then null
    when p_value ~* '^https?://' or p_value ~* '^(www\.|m\.)?(goodreads\.com|reado\.app)(/|$)' then
      case when char_length(p_value) <= 200
             and p_value ~* '^(https?://)?(www\.|m\.)?(goodreads\.com|reado\.app)(/\S*)?$'
           then null else 'goodreads_link_invalid' end
    when char_length(p_value) > 40 then 'goodreads_too_long'
    else null
  end;
$$;

comment on function public.goodreads_problem(text) is
  'What is wrong with a Goodreads/READO entry, or null: a link (http(s):// or starting with the host) must lead '
  'to goodreads.com or reado.app and be at most 200 characters (goodreads_link_invalid); a name is at most 40 '
  '(goodreads_too_long). web/app/data/more.ts mirrors it.';

revoke all on function public.goodreads_problem(text) from public, anon;
grant execute on function public.goodreads_problem(text) to authenticated;

alter table public.profile_handles
  drop constraint profile_handles_goodreads_len;

alter table public.profile_handles
  add constraint profile_handles_goodreads_valid check (
    goodreads is null or (char_length(goodreads) >= 1 and public.goodreads_problem(goodreads) is null));

comment on table public.profile_handles is
  'Her Instagram handle (normalised: lower case, no @, no URL) and her Goodreads or READO name or the link to her '
  'profile there (stored as given, trimmed; goodreads_problem()). Shown only to members she is connected with '
  '(member_handles) and to the Orga (admin_member); never on the map, never in member_profile(). No grant: '
  'written by set_handles(), read through member_handles().';

create or replace function public.set_handles(p_instagram text, p_goodreads text)
returns table (instagram text, goodreads text)
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_instagram text;
  v_goodreads text := nullif(btrim(coalesce(p_goodreads, '')), '');
  v_problem text;
begin
  if v_uid is null or not exists (select 1 from public.profiles p where p.id = v_uid) then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if nullif(btrim(coalesce(p_instagram, '')), '') is not null then
    v_instagram := public.normalise_instagram(p_instagram);
    if v_instagram is null then
      raise exception 'instagram_invalid' using errcode = 'check_violation';
    end if;
  end if;
  v_problem := public.goodreads_problem(v_goodreads);
  if v_problem is not null then
    raise exception '%', v_problem using errcode = 'check_violation';
  end if;

  if v_instagram is null and v_goodreads is null then
    delete from public.profile_handles h where h.profile_id = v_uid;
  else
    insert into public.profile_handles as h (profile_id, instagram, goodreads)
    values (v_uid, v_instagram, v_goodreads)
    on conflict (profile_id) do update
      set instagram = excluded.instagram, goodreads = excluded.goodreads, updated_at = now();
  end if;

  instagram := v_instagram;
  goodreads := v_goodreads;
  return next;
end;
$$;

comment on function public.set_handles(text, text) is
  'Stores (both blank: removes) the caller''s Instagram handle (normalise_instagram) and Goodreads/READO name or '
  'profile link (trimmed, as given; goodreads_problem()) and returns them as stored. Raises not_signed_in, '
  'instagram_invalid, goodreads_too_long, goodreads_link_invalid.';

revoke all on function public.set_handles(text, text) from public, anon;
grant execute on function public.set_handles(text, text) to authenticated;
