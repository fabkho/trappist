CREATE OR REPLACE FUNCTION public.set_group_admin(p_conversation uuid, p_member uuid, p_admin boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_target text;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_admin is null then
    raise exception 'group_unavailable' using errcode = 'check_violation';
  end if;

  perform public.group_lock(p_conversation);
  v_role := public.group_active_role(p_conversation, v_uid);
  if v_role is null then
    raise exception 'group_unavailable' using errcode = 'check_violation';
  end if;
  if v_role <> 'admin' then
    raise exception 'group_not_admin' using errcode = 'check_violation';
  end if;

  select m.role into v_target from public.chat_group_members m
   where m.conversation_id = p_conversation and m.member_id = p_member and m.left_at is null;
  if not found then
    raise exception 'group_member_unavailable' using errcode = 'check_violation';
  end if;

  if p_admin then
    -- Any member may be made admin; one who is admin already says nothing.
    if v_target <> 'admin' then
      update public.chat_group_members m set role = 'admin'
       where m.conversation_id = p_conversation and m.member_id = p_member;
      perform public.group_system_line(p_conversation, 'group_admin', v_uid, p_member);
      perform public.group_changed(p_conversation);
    end if;
  elsif v_target = 'admin' then
    -- Any admin may be taken back, also another admin and herself, as long as one admin stays.
    if not exists (select 1 from public.chat_group_members m
                    where m.conversation_id = p_conversation and m.role = 'admin' and m.member_id <> p_member
                      and public.group_member_active(m.conversation_id, m.member_id)) then
      raise exception 'group_last_admin' using errcode = 'check_violation';
    end if;
    update public.chat_group_members m set role = 'member'
     where m.conversation_id = p_conversation and m.member_id = p_member;
    perform public.group_system_line(p_conversation, 'group_admin_removed', v_uid, p_member);
    perform public.group_changed(p_conversation);
  end if;
end;
$function$
;
