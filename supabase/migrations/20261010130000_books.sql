-- Top three and the three a member could not stand (spec 4.2, fields 6 and 7; #7).
--
-- One row per book rather than six columns on the profile: the map's profile
-- sheet lists them, a future search may want them, and "at least one
-- favourite" is a question about rows.

create table public.books (
  id         uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles on delete cascade,
  kind       text not null,
  position   smallint not null,
  title      text not null,
  author     text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint books_kind_known check (kind in ('top', 'hate')),
  constraint books_position_range check (position between 1 and 3),
  constraint books_title_len check (char_length(title) between 1 and 120),
  constraint books_author_len check (author is null or char_length(author) between 1 and 80),
  constraint books_one_per_slot unique (profile_id, kind, position)
);

comment on table public.books is
  'A member''s top three (kind = top) and up to three she could not stand (kind = hate), in order. '
  'Replaced a list at a time through set_books().';

-- The unique constraint's index covers profile → books; nothing asks the other way yet.

create trigger books_touch_updated_at
  before update on public.books
  for each row execute function public.touch_updated_at();

-- Blank is absent, as on profiles: an untouched author field is no author.
create or replace function public.books_prepare()
returns trigger
language plpgsql
set search_path = public, pg_catalog
as $$
begin
  new.title  := btrim(coalesce(new.title, ''));
  new.author := nullif(btrim(new.author), '');
  return new;
end;
$$;

create trigger books_prepare
  before insert or update on public.books
  for each row execute function public.books_prepare();

-- ------------------------------------------------------------------------ RLS

alter table public.books enable row level security;

-- Supabase's defaults hand a new table to everyone; a visitor has no business
-- here and a member needs exactly the four verbs, narrowed by the policies.
revoke all on public.books from anon, authenticated;
grant select, insert, update, delete on public.books to authenticated;

-- Reading is the profile gate's business (it arrives with the gate migration);
-- until then a member reads her own books only.
create policy books_select_own on public.books
  for select to authenticated using (profile_id = auth.uid());

create policy books_insert_own on public.books
  for insert to authenticated with check (profile_id = auth.uid());

create policy books_update_own on public.books
  for update to authenticated using (profile_id = auth.uid()) with check (profile_id = auth.uid());

create policy books_delete_own on public.books
  for delete to authenticated using (profile_id = auth.uid());

create policy books_admin_all on public.books
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ------------------------------------------------------------------ set_books

-- A list is edited as a list: three fields on a screen, saved together. Doing
-- that as single-row writes would mean shuffling positions under a unique
-- constraint and leaving half a list behind when the third write fails. One
-- call, one transaction: the old list goes and the new one arrives, or nothing
-- changes.
--
-- Security invoker on purpose: it runs with the member's own rights, so the
-- policies above still decide whose books it may touch.
create or replace function public.set_books(p_kind text, p_items jsonb)
returns void
language plpgsql
security invoker
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_kind is null or p_kind not in ('top', 'hate') then
    raise exception 'books_kind_unknown' using errcode = 'check_violation';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'books_items_invalid' using errcode = 'check_violation';
  end if;
  if jsonb_array_length(p_items) > 3 then
    raise exception 'books_too_many' using errcode = 'check_violation';
  end if;

  -- A complete profile keeps at least one favourite (complete_profile() asks
  -- for one); emptying the list would quietly un-complete it. The profile is
  -- the caller's own, which the select policy lets her read.
  if p_kind = 'top' and jsonb_array_length(p_items) = 0
     and exists (select 1 from public.profiles where id = v_uid and completed_at is not null) then
    raise exception 'top_books_required' using errcode = 'check_violation';
  end if;

  delete from public.books where profile_id = v_uid and kind = p_kind;

  -- Positions follow the array order. A missing title arrives as '' and is
  -- refused by books_title_len, which rolls the delete back with it.
  insert into public.books (profile_id, kind, position, title, author)
  select v_uid, p_kind, t.ord::smallint,
         coalesce(t.item ->> 'title', ''), t.item ->> 'author'
  from jsonb_array_elements(p_items) with ordinality as t(item, ord);
end;
$$;

comment on function public.set_books(text, jsonb) is
  'Replaces the caller''s list of one kind (top|hate) with p_items, a JSON array of up to three '
  '{title, author?} in display order. Atomic: on any error the old list stays.';

revoke all on function public.set_books(text, jsonb) from public, anon;
grant execute on function public.set_books(text, jsonb) to authenticated;
