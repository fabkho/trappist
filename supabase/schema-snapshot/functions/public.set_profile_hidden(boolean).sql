CREATE OR REPLACE FUNCTION public.set_profile_hidden(p_hidden boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid;
  v_was boolean;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if public.is_banned(v_uid) then
    raise exception 'account_banned' using errcode = 'insufficient_privilege';
  end if;
  if p_hidden is null then
    raise exception 'profile_hidden_required' using errcode = 'check_violation';
  end if;

  select a.hidden into v_was from public.accounts a where a.id = v_uid for update;
  if not found then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  if v_was is distinct from p_hidden then
    update public.accounts set hidden = p_hidden where id = v_uid;
    perform public.admin_log_write(case when p_hidden then 'profile_hidden' else 'profile_shown' end,
                                   v_uid, public.account_label(v_uid));
  end if;
  return p_hidden;
end;
$function$
;
