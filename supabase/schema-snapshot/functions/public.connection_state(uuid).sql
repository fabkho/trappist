CREATE OR REPLACE FUNCTION public.connection_state(p_other uuid)
 RETURNS TABLE(state text, connection_id uuid)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_row public.connections;
  v_state text;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  if not public.blocked_between(v_uid, p_other)
     and not public.is_banned(v_uid) and not public.is_banned(p_other) then
    select * into v_row from public.connections c
     where least(c.requester_id, c.addressee_id) = least(v_uid, p_other)
       and greatest(c.requester_id, c.addressee_id) = greatest(v_uid, p_other);
  end if;

  v_state := public.connection_view(v_row, v_uid);
  state := v_state;
  connection_id := case when v_state = 'none' then null else v_row.id end;
  return next;
end;
$function$
;
