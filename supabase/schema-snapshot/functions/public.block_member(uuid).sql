CREATE OR REPLACE FUNCTION public.block_member(p_member uuid)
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
  if p_member is null or p_member = v_uid then
    raise exception 'block_self' using errcode = 'check_violation';
  end if;
  -- Any member who exists, whether or not the caller can see her: refusing a
  -- member who blocked her first would tell her so.
  if not exists (select 1 from public.profiles where id = p_member) then
    raise exception 'block_member_unavailable' using errcode = 'check_violation';
  end if;

  -- The same pair lock as request_connection(), so a request cannot slip in
  -- between the block and the clean-up below.
  perform pg_advisory_xact_lock(hashtextextended(
    'connection_pair:' || least(v_uid, p_member)::text || greatest(v_uid, p_member)::text, 0));

  insert into public.blocks (blocker_id, blocked_id)
  values (v_uid, p_member)
  on conflict do nothing;

  -- Pending requests between the two end here, whoever asked: withdrawn on both
  -- sides, so unblocking later starts from nothing (either may ask again). An
  -- accepted pair stays connected; its conversation is kept, inert and hidden
  -- while the block stands. A declined row stays declined (no asking again).
  -- The trigger stays quiet about it (a block is between them now).
  delete from public.connections c
   where c.status = 'pending'
     and least(c.requester_id, c.addressee_id) = least(v_uid, p_member)
     and greatest(c.requester_id, c.addressee_id) = greatest(v_uid, p_member);

  -- Her own devices: the member is gone from her inbox and her map.
  perform realtime.send(jsonb_build_object('member_id', p_member, 'state', 'none'),
                        'inbox.changed', public.member_topic(v_uid), true);
end;
$function$
;
