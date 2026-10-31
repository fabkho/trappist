CREATE OR REPLACE FUNCTION public.request_connection(p_addressee uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_row public.connections;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_addressee is null or p_addressee = v_uid then
    raise exception 'connection_self' using errcode = 'check_violation';
  end if;
  if not public.profile_is_complete(v_uid) then
    raise exception 'connection_profile_incomplete' using errcode = 'check_violation';
  end if;
  -- Her request would land in an inbox whose sender cannot be opened.
  if public.profile_hidden(v_uid) then
    raise exception 'connection_requester_hidden' using errcode = 'check_violation';
  end if;
  -- Unfinished, gone, blocked and hidden all read the same: she is not
  -- somebody the caller can see, so not somebody she can ask.
  if not public.member_visible(p_addressee) then
    raise exception 'connection_member_unavailable' using errcode = 'check_violation';
  end if;

  -- One request at a time per member, and per pair (two members asking each
  -- other at once meet one row, not a unique violation). Requester lock first;
  -- the pair lock is shared, so no cycle.
  perform pg_advisory_xact_lock(hashtextextended('connection_requester:' || v_uid::text, 0));
  perform pg_advisory_xact_lock(hashtextextended(
    'connection_pair:' || least(v_uid, p_addressee)::text || greatest(v_uid, p_addressee)::text, 0));

  select * into v_row from public.connections c
   where least(c.requester_id, c.addressee_id) = least(v_uid, p_addressee)
     and greatest(c.requester_id, c.addressee_id) = greatest(v_uid, p_addressee)
   for update;

  if found then
    if v_row.status = 'accepted' then
      raise exception 'connection_already_connected' using errcode = 'unique_violation';
    end if;
    if v_row.requester_id = v_uid and (v_row.status = 'pending' or v_row.withdrawn_at is null) then
      -- Pending, or declined while she still sees it as pending: the same refusal.
      raise exception 'connection_already_requested' using errcode = 'unique_violation';
    end if;
    if v_row.addressee_id = v_uid and v_row.status = 'pending' then
      raise exception 'connection_incoming_pending' using errcode = 'unique_violation';
    end if;
  end if;

  if v_row.id is null then
    insert into public.connections (requester_id, addressee_id)
    values (v_uid, p_addressee)
    returning id into v_id;
  elsif v_row.requester_id = v_uid then
    -- Her own declined request, which she had withdrawn: asking again lands
    -- back on it. The decline stands and reaches nobody; she sees `requested`,
    -- with a new id and dated now like any fresh request, so nothing she can
    -- read tells this row from one that never was declined.
    update public.connections
       set id = gen_random_uuid(), withdrawn_at = null, created_at = now()
     where id = v_row.id
    returning id into v_id;
  else
    -- She once declined the other member, who now hears from her: the old row
    -- becomes a fresh pending request in her direction (new id, new date).
    update public.connections
       set id = gen_random_uuid(), requester_id = v_uid, addressee_id = p_addressee, status = 'pending',
           created_at = now(), responded_at = null, withdrawn_at = null
     where id = v_row.id
    returning id into v_id;
  end if;

  return v_id;
end;
$function$
;
