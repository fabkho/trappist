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
  if p_hidden is null then
    raise exception 'profile_hidden_required' using errcode = 'check_violation';
  end if;
  -- admin_only for a member, a banned admin and nobody signed in.
  v_uid := public.require_admin();

  select a.hidden into v_was from public.accounts a where a.id = v_uid for update;
  if p_hidden and public.is_host_account(v_uid) then
    raise exception 'host_cannot_hide' using errcode = 'check_violation';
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
