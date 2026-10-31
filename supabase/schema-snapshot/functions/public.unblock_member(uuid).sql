CREATE OR REPLACE FUNCTION public.unblock_member(p_member uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_state text;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  delete from public.blocks where blocker_id = v_uid and blocked_id = p_member;
  if not found then
    return;
  end if;

  -- Her own devices learn where she now stands (connected again, or none, or
  -- still none when the other member blocks her too). The other member hears
  -- nothing: she never heard of the block either.
  select s.state into v_state from public.connection_state(p_member) s;
  perform realtime.send(jsonb_build_object('member_id', p_member, 'state', v_state),
                        'inbox.changed', public.member_topic(v_uid), true);
end;
$function$
;
