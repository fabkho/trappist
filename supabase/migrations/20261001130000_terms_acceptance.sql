-- Terms & Privacy have to be accepted at signup (spec 4.1 U3). The checkbox on
-- the signup screen is a client, so the record of the acceptance — and the
-- refusal when it is missing — belong here, next to the invite gate.

alter table public.profiles add column terms_accepted_at timestamptz;

comment on column public.profiles.terms_accepted_at is
  'When the member accepted Terms & Privacy at signup (spec 4.1 U3). Set by the signup trigger; no account exists without it.';

-- Same trigger as the M0 migration, plus the terms check. Refusing before the
-- code is consumed keeps a half-finished signup from eating an invite — the
-- exception rolls the transaction back either way, but the order says what is
-- meant.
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

  -- The name is collected by the profile wizard (M1), not at signup: the
  -- address and the invite are all an account needs to exist.
  insert into public.profiles (id, name, invite_code_id, terms_accepted_at)
  values (new.id, v_name, v_invite.id, now());

  return new;
end;
$$;
