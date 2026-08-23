-- M0 — accounts, invite-code gated signup, minimal profile row.
-- Profile fields beyond the essentials arrive in M1 (profile wizard).

create extension if not exists citext;

-- ---------------------------------------------------------------- invite codes

create table public.invite_codes (
  id          uuid primary key default gen_random_uuid(),
  code        citext not null unique,
  label       text,
  max_uses    integer not null default 1 check (max_uses > 0),
  uses        integer not null default 0 check (uses >= 0),
  expires_at  timestamptz,
  created_by  uuid references auth.users on delete set null,
  created_at  timestamptz not null default now(),
  constraint invite_codes_code_len check (char_length(code) between 4 and 32),
  constraint invite_codes_not_overused check (uses <= max_uses)
);

comment on table public.invite_codes is
  'Organizer-generated signup codes. Never readable by members; validated through security-definer functions only.';

create index invite_codes_code_idx on public.invite_codes (code);

-- -------------------------------------------------------------------- profiles

create type public.user_role as enum ('member', 'admin');

create table public.profiles (
  id            uuid primary key references auth.users on delete cascade,
  name          text,
  role          public.user_role not null default 'member',
  invite_code_id uuid references public.invite_codes on delete set null,
  completed_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint profiles_name_len check (name is null or char_length(name) between 2 and 40)
);

comment on column public.profiles.completed_at is
  'Set when the profile wizard is finished. Map and Inbox stay locked until then (spec 4.1 U5).';

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_touch_updated_at
  before update on public.profiles
  for each row execute function public.touch_updated_at();

-- --------------------------------------------------------------- invite checks

-- Cheap pre-flight for the signup form. Reveals only whether a code is usable,
-- never the row itself.
create or replace function public.invite_code_valid(p_code text)
returns boolean
language sql
security definer
set search_path = public, pg_catalog
stable
as $$
  select exists (
    select 1 from public.invite_codes c
    where c.code = p_code::citext
      and c.uses < c.max_uses
      and (c.expires_at is null or c.expires_at > now())
  );
$$;

revoke all on function public.invite_code_valid(text) from public;
grant execute on function public.invite_code_valid(text) to anon, authenticated;

-- The real gate. Runs inside the signup transaction: a raised exception rolls
-- the new auth.users row back, so an account can never exist without having
-- consumed a code.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_code text := nullif(trim(new.raw_user_meta_data ->> 'invite_code'), '');
  v_name text := nullif(trim(new.raw_user_meta_data ->> 'name'), '');
  v_invite public.invite_codes%rowtype;
begin
  if v_code is null then
    raise exception 'invite_code_required' using errcode = 'check_violation';
  end if;

  -- Lock the row so two simultaneous signups cannot exceed max_uses.
  select * into v_invite
  from public.invite_codes
  where code = v_code::citext
  for update;

  if not found then
    raise exception 'invite_code_invalid' using errcode = 'check_violation';
  end if;
  if v_invite.expires_at is not null and v_invite.expires_at <= now() then
    raise exception 'invite_code_expired' using errcode = 'check_violation';
  end if;
  if v_invite.uses >= v_invite.max_uses then
    raise exception 'invite_code_exhausted' using errcode = 'check_violation';
  end if;

  update public.invite_codes set uses = uses + 1 where id = v_invite.id;

  insert into public.profiles (id, name, invite_code_id)
  values (new.id, v_name, v_invite.id);

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ------------------------------------------------------------------------ RLS

alter table public.profiles     enable row level security;
alter table public.invite_codes enable row level security;

create or replace function public.is_admin()
returns boolean
language sql
security definer
set search_path = public, pg_catalog
stable
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin'
  );
$$;

-- Creating a table grants nothing, so RLS policies alone would leave `profiles`
-- unreachable. Members get select and update; rows are then narrowed by the
-- policies below. No insert (the signup trigger owns that) and no delete
-- (account removal is a server-side routine in M4).
grant select, update on public.profiles to authenticated;

-- Members read every profile (blocking arrives in M4), write only their own.
create policy profiles_select_authenticated on public.profiles
  for select to authenticated using (true);

create policy profiles_update_own on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy profiles_admin_all on public.profiles
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Invite codes are admin-only. Signup reaches them through the security-definer
-- functions above, never through a policy.
--
-- The grant is revoked outright rather than left to RLS: without a table
-- privilege the codes are not merely filtered away, they are unreachable, and a
-- future policy mistake cannot expose them. Admin tooling arrives in M5 and will
-- go through security-definer RPCs for the same reason.
revoke all on public.invite_codes from anon, authenticated;

create policy invite_codes_admin_all on public.invite_codes
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- The role column is not the user's to change.
create or replace function public.forbid_role_self_escalation()
returns trigger
language plpgsql as $$
begin
  if new.role is distinct from old.role and not public.is_admin() then
    raise exception 'role_change_forbidden' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

create trigger profiles_forbid_role_escalation
  before update on public.profiles
  for each row execute function public.forbid_role_self_escalation();
