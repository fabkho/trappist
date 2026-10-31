CREATE OR REPLACE FUNCTION public.admin_delete_weekend(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_w public.weekends;
  v_codes integer;
  v_members integer;
begin
  perform public.require_admin();
  select * into v_w from public.weekends w where w.id = p_id for update;
  if not found then
    raise exception 'admin_weekend_unavailable' using errcode = 'no_data_found';
  end if;
  if v_w.is_active then
    raise exception 'admin_weekend_active' using errcode = 'check_violation';
  end if;

  select count(*)::integer into v_members from public.profile_weekends pw where pw.weekend_id = p_id;
  with gone as (delete from public.invite_codes c where c.weekend_id = p_id returning 1)
  select count(*)::integer into v_codes from gone;

  delete from public.weekends where id = p_id;  -- profile_weekends cascade

  perform public.admin_log_write('weekend_deleted', p_id, public.weekend_name(v_w.title, v_w.volume),
    jsonb_build_object('volume', v_w.volume, 'starts_on', v_w.starts_on, 'ends_on', v_w.ends_on,
                       'location', v_w.location, 'invite_codes', v_codes, 'members', v_members));
end;
$function$
;
