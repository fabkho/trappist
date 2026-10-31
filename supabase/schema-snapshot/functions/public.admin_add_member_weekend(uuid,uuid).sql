CREATE OR REPLACE FUNCTION public.admin_add_member_weekend(p_member uuid, p_weekend uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_title text;
begin
  perform public.require_admin();
  if not exists (select 1 from public.profiles where id = p_member) then
    raise exception 'admin_member_unavailable' using errcode = 'no_data_found';
  end if;
  -- From the weekends the Orga still offers; a retired one is restored first.
  select public.weekend_name(w.title, w.volume) into v_title
    from public.weekends w where w.id = p_weekend and w.is_active;
  if not found then
    raise exception 'admin_weekend_unavailable' using errcode = 'no_data_found';
  end if;

  insert into public.profile_weekends (profile_id, weekend_id) values (p_member, p_weekend)
  on conflict do nothing;
  if not found then
    return false;
  end if;

  perform public.admin_log_write('member_weekend_added', p_member, public.account_label(p_member),
    jsonb_build_object('weekend_id', p_weekend, 'weekend_title', v_title));
  return true;
end;
$function$
;
