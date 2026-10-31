CREATE OR REPLACE FUNCTION public.group_stand_in(p_conversation uuid, p_exclude uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_next uuid;
  v_active boolean;
begin
  if exists (select 1 from public.chat_group_members m
              where m.conversation_id = p_conversation and m.role = 'admin' and m.left_at is null
                and m.member_id is distinct from p_exclude
                and public.group_member_active(m.conversation_id, m.member_id)) then
    return null;
  end if;

  select m.member_id, public.group_member_active(m.conversation_id, m.member_id) into v_next, v_active
    from public.chat_group_members m
   where m.conversation_id = p_conversation and m.left_at is null and m.member_id is distinct from p_exclude
     and exists (select 1 from public.profiles p where p.id = m.member_id)
   order by not (public.group_member_active(m.conversation_id, m.member_id) and not public.profile_hidden(m.member_id)),
            not public.group_member_active(m.conversation_id, m.member_id),
            m.joined_at, m.member_id
   limit 1;
  if v_next is null then
    return null;
  end if;
  -- Nobody active left to take it and an admin waiting already: nothing to do.
  if not v_active and exists (select 1 from public.chat_group_members m
                                 where m.conversation_id = p_conversation and m.role = 'admin' and m.left_at is null
                                   and m.member_id is distinct from p_exclude
                                   and exists (select 1 from public.profiles p where p.id = m.member_id)) then
    return null;
  end if;

  update public.chat_group_members m set role = 'admin'
   where m.conversation_id = p_conversation and m.member_id = v_next;
  perform public.group_system_line(p_conversation, 'group_admin', null, v_next);
  return v_next;
end;
$function$
;
