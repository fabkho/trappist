CREATE OR REPLACE FUNCTION public.admin_restore_profile_option(p_id uuid)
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
  if v_row.retired_at is null then
    return;
  end if;
  -- An offered option has taken its label meanwhile: rename one first.
  perform public.profile_option_label(v_row.kind, v_row.label, p_id);
  perform pg_advisory_xact_lock(hashtext('profile_options:' || v_row.kind));
  update public.profile_options
     set retired_at = null,
         position = coalesce((select max(o.position) from public.profile_options o
                               where o.kind = v_row.kind and o.retired_at is null), 0) + 1
   where id = p_id;
  perform public.admin_log_write('option_restored', p_id, v_row.label, jsonb_build_object('kind', v_row.kind));
end;
$function$
;
