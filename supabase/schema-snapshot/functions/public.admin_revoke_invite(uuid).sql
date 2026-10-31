CREATE OR REPLACE FUNCTION public.admin_revoke_invite(p_id uuid)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := public.require_admin();
  v_row public.invite_codes;
begin
  select * into v_row from public.invite_codes where id = p_id for update;
  if not found then
    raise exception 'admin_invite_unavailable' using errcode = 'no_data_found';
  end if;
  -- Idempotent: revoked once is revoked, at the first moment.
  if v_row.revoked_at is not null then
    return v_row.revoked_at;
  end if;

  update public.invite_codes set revoked_at = now(), revoked_by = v_uid where id = p_id
  returning revoked_at into v_row.revoked_at;
  perform public.admin_log_write('invite_revoked', p_id, v_row.code::text, '{}'::jsonb);
  return v_row.revoked_at;
end;
$function$
;
