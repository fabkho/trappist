CREATE OR REPLACE FUNCTION public.admin_resolve_report(p_id uuid)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := public.require_admin();
  v_row public.reports;
begin
  select * into v_row from public.reports where id = p_id for update;
  if not found then
    raise exception 'admin_report_unavailable' using errcode = 'no_data_found';
  end if;
  if v_row.resolved_at is not null then
    return v_row.resolved_at;
  end if;

  update public.reports set resolved_at = now(), resolved_by = v_uid where id = p_id;
  perform public.admin_log_write('report_resolved', p_id, public.account_label(v_row.reported_id),
    jsonb_build_object('reason', v_row.reason, 'reported_id', v_row.reported_id));
  return now();
end;
$function$
;
