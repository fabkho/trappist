CREATE OR REPLACE FUNCTION public.join_community(p_conversation uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_visibility text;
  v_row public.chat_group_members;
  v_now timestamptz;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if not public.profile_is_complete(v_uid) or public.is_banned(v_uid) then
    raise exception 'group_not_allowed' using errcode = 'check_violation';
  end if;
  if public.profile_hidden(v_uid) then
    raise exception 'group_member_hidden' using errcode = 'check_violation';
  end if;

  perform public.group_lock(p_conversation);
  select g.visibility into v_visibility from public.chat_groups g where g.conversation_id = p_conversation;
  if v_visibility is distinct from 'public' then
    raise exception 'group_unavailable' using errcode = 'check_violation';
  end if;

  select m.* into v_row from public.chat_group_members m
   where m.conversation_id = p_conversation and m.member_id = v_uid;
  if v_row.member_id is not null then
    if v_row.left_at is null then
      return; -- active member already: no line, no rate, no broadcast
    end if;
    if v_row.left_reason = 'removed' then
      raise exception 'group_removed' using errcode = 'check_violation';
    end if;
  end if;

  if (select count(*) from public.chat_group_members m
       where m.conversation_id = p_conversation and m.left_at is null) >= public.group_cap('public') then
    raise exception 'group_too_many' using errcode = 'check_violation';
  end if;
  if public.group_rate_used(v_uid, 'join') >= 30 then
    raise exception 'group_rate_limited' using errcode = 'check_violation';
  end if;

  v_now := clock_timestamp();
  if v_row.member_id is null then
    insert into public.chat_group_members (conversation_id, member_id, role, added_by, joined_at, last_read_at, notify)
    values (p_conversation, v_uid, 'member', null, v_now, v_now, false);
  else
    -- Coming back is an update with a new joined_at, added_by null (she came in herself), a plain member, notify off.
    update public.chat_group_members m
       set left_at = null, left_reason = null, added_by = null, role = 'member', joined_at = v_now,
           last_read_at = v_now, notify = false
     where m.conversation_id = p_conversation and m.member_id = v_uid;
  end if;
  insert into public.chat_group_rate_log (actor_id, kind, n) values (v_uid, 'join', 1);
  perform public.group_system_line(p_conversation, 'group_joined', null, v_uid);
  perform public.group_changed(p_conversation);
end;
$function$
;
