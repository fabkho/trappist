CREATE OR REPLACE FUNCTION public.respond_connection(p_id uuid, p_accept boolean)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_row public.connections;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_accept is null then
    raise exception 'connection_answer_required' using errcode = 'check_violation';
  end if;

  select * into v_row from public.connections where id = p_id for update;
  -- Not hers to answer, or from somebody she cannot see (banned), reads the
  -- same as not there.
  if not found or v_row.addressee_id <> v_uid or not public.visible_between(v_uid, v_row.requester_id) then
    raise exception 'connection_not_found' using errcode = 'no_data_found';
  end if;
  if v_row.status <> 'pending' then
    raise exception 'connection_not_pending' using errcode = 'check_violation';
  end if;

  update public.connections
     set status = case when p_accept then 'accepted' else 'declined' end,
         responded_at = now()
   where id = p_id;

  return case when p_accept then 'connected' else 'none' end;
end;
$function$
;
