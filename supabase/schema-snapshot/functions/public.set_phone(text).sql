CREATE OR REPLACE FUNCTION public.set_phone(p_phone text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_phone text;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  -- Blank: she no longer wants one stored. What she shared stays shared.
  if btrim(coalesce(p_phone, '')) = '' then
    delete from public.member_phones where profile_id = v_uid;
    return null;
  end if;

  v_phone := public.normalise_phone(p_phone);
  if v_phone is null then
    raise exception 'phone_invalid' using errcode = 'check_violation';
  end if;

  insert into public.member_phones (profile_id, phone)
  values (v_uid, v_phone)
  on conflict (profile_id) do update set phone = excluded.phone, updated_at = now();
  return v_phone;
end;
$function$
;
