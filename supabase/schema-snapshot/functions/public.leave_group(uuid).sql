CREATE OR REPLACE FUNCTION public.leave_group(p_conversation uuid)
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
  -- Her own row: she may leave also while banned or incomplete (group_member_active would refuse), but not twice.
  select m.role into v_role from public.chat_group_members m
   where m.conversation_id = p_conversation and m.member_id = v_uid and m.left_at is null;
  if not found then
    raise exception 'group_unavailable' using errcode = 'check_violation';
  end if;

  update public.chat_group_members m
     set left_at = clock_timestamp(), left_reason = 'left'
   where m.conversation_id = p_conversation and m.member_id = v_uid;

  -- Nobody left: the group goes (its messages and files through the trash and the sweep).
  if not exists (select 1 from public.chat_group_members m
                  where m.conversation_id = p_conversation and m.left_at is null) then
    delete from public.conversations where id = p_conversation;
    return;
  end if;

  perform public.group_system_line(p_conversation, 'group_left', v_uid, null);
  if v_role = 'admin' then
    perform public.group_stand_in(p_conversation, null);
  end if;
  perform public.group_changed(p_conversation, array[v_uid]);
end;
$function$
;
