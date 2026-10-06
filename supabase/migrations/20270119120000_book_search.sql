-- The book search in the profile's book lists (Top 3, Nicht meins, SuB-Leichen).
--
-- The search itself is the Edge Function `books` (supabase/functions/books):
-- it asks Apple Books and Open Library from our server, so the phone never
-- talks to them. The function asks this rule with the member's own token
-- before it searches or streams a cover. Nothing is stored: a picked book is
-- saved as title and author like a typed one (no external id; see SPEC.md).
--
-- Unlike gifs_allowed() the profile need not be complete: the wizard's book
-- steps come before the profile is.

create or replace function public.books_allowed()
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select auth.uid() is not null
     and exists (select 1 from public.profiles where id = auth.uid())
     and not public.is_banned(auth.uid());
$$;

comment on function public.books_allowed() is
  'Whether the caller may use the book search: signed in, a profile (complete or not), not banned. Asked by '
  'the Edge Function `books` with the member''s token.';

revoke all on function public.books_allowed() from public, anon;
grant execute on function public.books_allowed() to authenticated;
