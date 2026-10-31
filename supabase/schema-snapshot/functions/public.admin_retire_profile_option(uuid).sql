CREATE OR REPLACE FUNCTION public.admin_retire_profile_option(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_row public.profile_options;
begin
  perform public.require_admin();
  select * into v_row from public.profile_options o where o.id = p_id for update;
  if not found then
    raise exception 'option_not_found' using errcode = 'no_data_found';
  end if;
  if v_row.retired_at is not null then
    return;
  end if;
  update public.profile_options set retired_at = now() where id = p_id;
  perform public.admin_log_write('option_retired', p_id, v_row.label,
    jsonb_build_object('kind', v_row.kind, 'members', public.profile_option_members(v_row.kind, v_row.key)));
end;
$function$
;
