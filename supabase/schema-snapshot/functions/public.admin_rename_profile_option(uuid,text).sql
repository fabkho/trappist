CREATE OR REPLACE FUNCTION public.admin_rename_profile_option(p_id uuid, p_label text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_row   public.profile_options;
  v_label text;
begin
  perform public.require_admin();
  select * into v_row from public.profile_options o where o.id = p_id for update;
  if not found then
    raise exception 'option_not_found' using errcode = 'no_data_found';
  end if;
  v_label := public.profile_option_label(v_row.kind, p_label, p_id);
  if v_label = v_row.label then
    return;
  end if;
  update public.profile_options set label = v_label where id = p_id;
  perform public.admin_log_write('option_renamed', p_id, v_label,
    jsonb_build_object('kind', v_row.kind, 'from', v_row.label));
end;
$function$
;
