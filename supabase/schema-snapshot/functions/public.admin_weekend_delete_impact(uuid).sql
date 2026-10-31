CREATE OR REPLACE FUNCTION public.admin_weekend_delete_impact(p_id uuid)
 RETURNS TABLE(volume integer, invite_codes integer, members integer, is_active boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
begin
  perform public.require_admin();
  return query
    select w.volume,
           (select count(*)::integer from public.invite_codes c where c.weekend_id = w.id),
           (select count(*)::integer from public.profile_weekends pw where pw.weekend_id = w.id),
           w.is_active
      from public.weekends w
     where w.id = p_id;
  if not found then
    raise exception 'admin_weekend_unavailable' using errcode = 'no_data_found';
  end if;
end;
$function$
;
