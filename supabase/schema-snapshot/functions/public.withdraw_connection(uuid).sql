CREATE OR REPLACE FUNCTION public.withdraw_connection(p_id uuid)
 RETURNS void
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

  select * into v_row from public.connections where id = p_id for update;
  -- Gone already (withdrawn before, or a declined one she withdrew) reads as
  -- not there, as does a row that is not hers to withdraw.
  if not found or v_row.requester_id <> v_uid or v_row.withdrawn_at is not null then
    raise exception 'connection_not_found' using errcode = 'no_data_found';
  end if;
  if v_row.status = 'accepted' then
    raise exception 'connection_not_pending' using errcode = 'check_violation';
  end if;

  if v_row.status = 'pending' then
    delete from public.connections where id = p_id;
  else
    -- Declined, which to her is still pending: it goes from her view, the
    -- decline stays so she cannot ask again.
    update public.connections set withdrawn_at = now() where id = p_id;
  end if;
end;
$function$
;
