-- Account facts out of the public profile.
--
-- `profiles` is read by every member (`profiles_select_authenticated`) and
-- written by its owner on every column (`grant update on profiles` plus
-- `profiles_update_own`). That is right for the half of a profile the map and
-- the profile sheet are made of, and wrong for the three columns that decide
-- what an account may do and how it got in: every member could read everyone's
-- role and invite, and an owner could rewrite her own invite and the record of
-- her consent. Those are not profile content, so they move to a table of their
-- own and `profiles` keeps only what members are meant to show each other.

create table public.accounts (
  id                uuid primary key references auth.users on delete cascade,
  role              public.user_role not null default 'member',
  invite_code_id    uuid references public.invite_codes on delete set null,
  terms_accepted_at timestamptz not null,
  created_at        timestamptz not null default now()
);

comment on table public.accounts is
  'One row per auth user: the role, the invite it came in on, the recorded consent. Private to its '
  'owner and the admins, unlike profiles. Created by the signup trigger; deleted with the auth user.';

comment on column public.accounts.terms_accepted_at is
  'When the member accepted what the signup checkbox promised (spec 4.1 U3). Today that is the '
  'privacy policy alone; this column and the `terms_accepted` signup metadata key keep their names '
  'and will cover Terms & Privacy both once Trappist has its own legal pages (#22).';

-- Accounts made before the checkbox existed (the M0 migration had no terms
-- column) have no acceptance to carry over, so they are backfilled with the
-- moment the profile was created.
insert into public.accounts (id, role, invite_code_id, terms_accepted_at, created_at)
select id, role, invite_code_id, coalesce(terms_accepted_at, created_at), created_at
from public.profiles;

-- ------------------------------------------------------------------------ RLS

alter table public.accounts enable row level security;

-- A new table in `public` arrives with everything granted to the API roles
-- (Supabase's default privileges), which is the opposite of what this table
-- wants, so the slate is wiped first. A visitor has no business here at all,
-- not even a filtered-away one.
revoke all on public.accounts from anon, authenticated;

-- No insert and no delete: rows are made by the signup trigger and die with the
-- auth user. The only column a request may ever change is `role`, so the update
-- grant names it — an attempt at `invite_code_id` or `terms_accepted_at` is
-- refused on privilege, before RLS is ever consulted.
grant select on public.accounts to authenticated;
grant update (role) on public.accounts to authenticated;

create policy accounts_select_own on public.accounts
  for select to authenticated using (id = auth.uid());

create policy accounts_admin_all on public.accounts
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ------------------------------------------------------------- role and admin

-- Same rule as before, one table over: the role now lives here.
create or replace function public.is_admin()
returns boolean
language sql
security definer
set search_path = public, pg_catalog
stable
as $$
  select exists (
    select 1 from public.accounts a
    where a.id = auth.uid() and a.role = 'admin'
  );
$$;

-- The guard from #33 keeps its trust logic unchanged; only what it sits on
-- moves. RLS already keeps a member's request away from any role at all, but
-- the guard is what still holds inside a security-definer function, where the
-- caller runs as the table owner and RLS no longer applies.
drop trigger profiles_forbid_role_escalation on public.profiles;

create trigger accounts_forbid_role_escalation
  before update on public.accounts
  for each row execute function public.forbid_role_self_escalation();

-- ---------------------------------------------------------------- the profile

-- Same gate as before, writing the account facts where they now belong.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_code text := nullif(trim(new.raw_user_meta_data ->> 'invite_code'), '');
  v_name text := nullif(trim(new.raw_user_meta_data ->> 'name'), '');
  v_terms text := new.raw_user_meta_data ->> 'terms_accepted';
  v_invite public.invite_codes%rowtype;
begin
  if v_code is null then
    raise exception 'invite_code_required' using errcode = 'check_violation';
  end if;

  if v_terms is distinct from 'true' then
    raise exception 'terms_required' using errcode = 'check_violation';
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

  insert into public.accounts (id, invite_code_id, terms_accepted_at)
  values (new.id, v_invite.id, now());

  -- The name is collected by the profile wizard (M1), not at signup: the
  -- address and the invite are all an account needs to exist.
  insert into public.profiles (id, name)
  values (new.id, v_name);

  return new;
end;
$$;

alter table public.profiles
  drop column role,
  drop column invite_code_id,
  drop column terms_accepted_at;

comment on table public.profiles is
  'The half of a member other members see. Name and completion today, the wizard''s fields in M1; '
  'what an account may do lives in public.accounts.';

-- Still written by the member herself, which is a placeholder: completing a
-- profile is the database's judgement to make once the wizard's fields exist (#5).
comment on column public.profiles.completed_at is
  'Set when the profile wizard is finished. Map and Inbox stay locked until then (spec 4.1 U5).';
