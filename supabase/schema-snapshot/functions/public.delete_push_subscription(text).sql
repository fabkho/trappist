CREATE OR REPLACE FUNCTION public.delete_push_subscription(p_endpoint text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if public.is_banned(v_uid) then
    raise exception 'account_banned' using errcode = 'insufficient_privilege';
  end if;
  -- Only her own; anybody else's endpoint is as good as not there.
  delete from public.push_subscriptions where endpoint = p_endpoint and profile_id = v_uid;
end;
$function$
;
