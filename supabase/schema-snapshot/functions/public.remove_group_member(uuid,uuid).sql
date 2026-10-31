CREATE OR REPLACE FUNCTION public.remove_group_member(p_conversation uuid, p_member uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_role text;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  perform public.group_lock(p_conversation);
  v_role := public.group_active_role(p_conversation, v_uid);
  if v_role is null then
    raise exception 'group_unavailable' using errcode = 'check_violation';
  end if;
  if v_role <> 'admin' then
    raise exception 'group_not_admin' using errcode = 'check_violation';
  end if;
  if p_member is not distinct from v_uid then
    raise exception 'group_remove_self' using errcode = 'check_violation';
  end if;

  update public.chat_group_members m
     set left_at = clock_timestamp(), left_reason = 'removed'
   where m.conversation_id = p_conversation and m.member_id = p_member and m.left_at is null;
  if not found then
    raise exception 'group_member_unavailable' using errcode = 'check_violation';
  end if;
  perform public.group_system_line(p_conversation, 'group_removed', v_uid, p_member);
  -- Her list drops the row: she is told too, though she is no member any more.
  perform public.group_changed(p_conversation, array[p_member]);
end;
$function$
;
