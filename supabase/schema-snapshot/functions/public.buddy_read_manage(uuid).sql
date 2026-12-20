CREATE OR REPLACE FUNCTION public.buddy_read_manage(p_buddy_read uuid)
 RETURNS buddy_reads
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_conversation uuid;
  v_role text;
  v_read public.buddy_reads;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  select b.conversation_id into v_conversation from public.buddy_reads b where b.id = p_buddy_read;
  if v_conversation is null then
    raise exception 'buddy_read_unavailable' using errcode = 'check_violation';
  end if;
  perform public.group_lock(v_conversation);
  if exists (select 1 from public.chat_groups g
              where g.conversation_id = v_conversation and g.visibility = 'public') then
    raise exception 'community_not_allowed' using errcode = 'check_violation';
  end if;
  v_role := public.group_active_role(v_conversation, v_uid);
  if v_role is null then
    raise exception 'buddy_read_unavailable' using errcode = 'check_violation';
  end if;
  if v_role <> 'admin' then
    raise exception 'group_not_admin' using errcode = 'check_violation';
  end if;
  select * into v_read from public.buddy_reads b where b.id = p_buddy_read for update;
  if not found then
    raise exception 'buddy_read_unavailable' using errcode = 'check_violation';
  end if;
  return v_read;
end;
$function$
;
