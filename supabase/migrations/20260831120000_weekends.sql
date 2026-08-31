-- The retreat weekends a profile points at. Catalogue only: members read it,
-- the organizer's CRUD screens arrive in M5. It has to exist now regardless,
-- because the profile wizard (spec 4.2, field 3) multi-selects from it and the
-- map filter chips (spec 4.3) group by it.

-- ------------------------------------------------------------------ weekends

create table public.weekends (
  id         uuid primary key default gen_random_uuid(),
  title      text not null,
  starts_on  date not null,
  ends_on    date not null,
  location   text not null,
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint weekends_title_len check (char_length(title) between 2 and 80),
  constraint weekends_location_len check (char_length(location) between 2 and 80),
  constraint weekends_dates_ordered check (ends_on >= starts_on)
);

comment on table public.weekends is
  'Retreat weekends, admin-maintained. Members reference them from their profile.';

comment on column public.weekends.is_active is
  'Whether the weekend is offered in the profile wizard. Not a synonym for "upcoming": '
  'members pick the retreats they attended, so past weekends stay active. Retiring a '
  'weekend hides it from new picks while leaving existing profile links intact.';

create trigger weekends_touch_updated_at
  before update on public.weekends
  for each row execute function public.touch_updated_at();

-- The wizard and the filter chips both want the catalogue in chronological
-- order, and both only ever ask for the active rows.
create index weekends_active_starts_on_idx
  on public.weekends (starts_on desc) where is_active;

-- ---------------------------------------------------------- profile_weekends

create table public.profile_weekends (
  profile_id uuid not null references public.profiles on delete cascade,
  weekend_id uuid not null references public.weekends on delete cascade,
  created_at timestamptz not null default now(),
  primary key (profile_id, weekend_id)
);

comment on table public.profile_weekends is
  'Which weekends a member attended. Cascades on both sides: a deleted account keeps '
  'no traces, and a weekend deleted outright takes its links with it — though the '
  'organizer is expected to deactivate rather than delete.';

-- The primary key covers profile -> weekends; the filter chips ask the other way.
create index profile_weekends_weekend_idx on public.profile_weekends (weekend_id);

-- ------------------------------------------------------------------------ RLS

alter table public.weekends         enable row level security;
alter table public.profile_weekends enable row level security;

-- Creating a table grants nothing, so the policies below would be dead letters
-- without this. Writes are granted to `authenticated` as a whole because admins
-- carry that role too; the admin-only policy is what actually narrows them.
grant select, insert, update, delete on public.weekends to authenticated;

create policy weekends_select_active on public.weekends
  for select to authenticated using (is_active);

create policy weekends_admin_all on public.weekends
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Everyone's weekends are visible: the profile sheet lists them and the map
-- filters on them, and members see each other across weekends (spec 9).
grant select, insert, delete on public.profile_weekends to authenticated;

create policy profile_weekends_select_authenticated on public.profile_weekends
  for select to authenticated using (true);

-- A member edits their own attendance only, and only towards a weekend the
-- catalogue still offers — otherwise a retired weekend could be re-attached by
-- anyone who kept its id. There is no update policy on purpose: the table is
-- all key, so a change is a delete plus an insert.
create policy profile_weekends_insert_own on public.profile_weekends
  for insert to authenticated with check (
    profile_id = auth.uid()
    and exists (select 1 from public.weekends w where w.id = weekend_id and w.is_active)
  );

create policy profile_weekends_delete_own on public.profile_weekends
  for delete to authenticated using (profile_id = auth.uid());

create policy profile_weekends_admin_all on public.profile_weekends
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
