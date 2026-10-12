-- redeem_invite() returns the weekend's volume as well (owner's round r5): the member sees „Volume 3“ after
-- redeeming, never the title. As in 20261231120000_weekends_from_invites.sql otherwise; replaced in place,
-- so its privileges stay.

create or replace function public.redeem_invite(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := nullif(upper(btrim(coalesce(p_code, ''))), '');
  v_invite public.invite_codes%rowtype;
  v_weekend public.weekends%rowtype;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  -- The request guard already refuses a banned member's token; asked again here
  -- so the rule holds for any caller.
  if public.is_banned(v_uid) then
    raise exception 'account_banned' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'profile_missing' using errcode = 'no_data_found';
  end if;
  if v_code is null then
    raise exception 'invite_code_required' using errcode = 'check_violation';
  end if;

  -- Locked like a signup's, so two redemptions cannot both take the last use.
  select * into v_invite from public.invite_codes where code = v_code::citext for update;
  if not found then
    raise exception 'invite_code_invalid' using errcode = 'check_violation';
  end if;
  if v_invite.weekend_id is null then
    raise exception 'invite_code_no_weekend' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.profile_weekends
              where profile_id = v_uid and weekend_id = v_invite.weekend_id) then
    raise exception 'invite_weekend_already_yours' using errcode = 'unique_violation';
  end if;
  if v_invite.revoked_at is not null then
    raise exception 'invite_code_revoked' using errcode = 'check_violation';
  end if;
  if v_invite.expires_at is not null and v_invite.expires_at <= now() then
    raise exception 'invite_code_expired' using errcode = 'check_violation';
  end if;
  if v_invite.uses >= v_invite.max_uses then
    raise exception 'invite_code_exhausted' using errcode = 'check_violation';
  end if;

  select * into v_weekend from public.weekends where id = v_invite.weekend_id;

  update public.invite_codes set uses = uses + 1 where id = v_invite.id;
  insert into public.profile_weekends (profile_id, weekend_id) values (v_uid, v_weekend.id);
  insert into public.invite_redemptions (invite_code_id, account_id, weekend_id)
  values (v_invite.id, v_uid, v_weekend.id)
  on conflict (invite_code_id, account_id) do update set weekend_id = excluded.weekend_id,
                                                         redeemed_at = excluded.redeemed_at;

  return jsonb_build_object('id', v_weekend.id, 'title', v_weekend.title, 'starts_on', v_weekend.starts_on,
                            'ends_on', v_weekend.ends_on, 'location', v_weekend.location,
                            'volume', v_weekend.volume);
end;
$$;

comment on function public.redeem_invite(text) is
  'A signed-in member (not banned) enters another weekend''s invite code ("Einladungscode einlösen"): the '
  'code''s weekend becomes hers, the code loses one use like at a signup, and the redemption is recorded. '
  'Returns the weekend {id, title, starts_on, ends_on, location, volume}. Case and surrounding blanks do not matter. '
  'Raises not_signed_in, account_banned, profile_missing, invite_code_required, invite_code_invalid (unknown), '
  'invite_code_no_weekend (an Orga code), invite_weekend_already_yours, invite_code_revoked, '
  'invite_code_expired, invite_code_exhausted.';
