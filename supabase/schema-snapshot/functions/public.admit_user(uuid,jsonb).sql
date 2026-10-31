CREATE OR REPLACE FUNCTION public.admit_user(p_id uuid, p_meta jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_invite public.invite_codes%rowtype;
begin
  -- An address can be confirmed more than once (an email change, a row fixed by
  -- hand). The invite was already paid for the first time.
  if exists (select 1 from public.accounts where id = p_id) then
    return;
  end if;

  v_invite := public.signup_invite(p_meta, true);

  update public.invite_codes set uses = uses + 1 where id = v_invite.id;

  insert into public.accounts (id, invite_code_id, terms_accepted_at)
  values (p_id, v_invite.id, now());

  -- The name is collected by the profile wizard (M1), not at signup: the
  -- address and the invite are all an account needs to exist.
  insert into public.profiles (id, name)
  values (p_id, nullif(trim(p_meta ->> 'name'), ''));

  -- The weekend the code belongs to is hers from the start. A code without one
  -- (the Orga's) gives none.
  if v_invite.weekend_id is not null then
    insert into public.profile_weekends (profile_id, weekend_id)
    values (p_id, v_invite.weekend_id)
    on conflict do nothing;
  end if;
end;
$function$
;
