CREATE OR REPLACE FUNCTION public.unhide_conversation(p_conversation uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_kind text;
  v_pinned boolean;
  v_hidden boolean;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if public.profile_hidden(v_uid) then
    raise exception 'group_member_hidden' using errcode = 'check_violation';
  end if;

  select c.kind into v_kind from public.conversations c where c.id = p_conversation;
  if v_kind = 'group' then
    if not public.group_member_active(p_conversation, v_uid) then
      raise exception 'group_unavailable' using errcode = 'check_violation';
    end if;
    raise exception 'group_leave_required' using errcode = 'check_violation';
  elsif not public.conversation_party(p_conversation) then
    raise exception 'message_conversation_unavailable' using errcode = 'check_violation';
  end if;

  delete from public.conversation_states s
   where s.member_id = v_uid and s.conversation_id = p_conversation
     and s.pinned_at is null;
  update public.conversation_states s
     set hidden_at = null
   where s.member_id = v_uid and s.conversation_id = p_conversation;

  select exists (select 1 from public.conversation_states s
                  where s.member_id = v_uid and s.conversation_id = p_conversation and s.pinned_at is not null),
         exists (select 1 from public.conversation_states s
                  where s.member_id = v_uid and s.conversation_id = p_conversation and s.hidden_at is not null)
    into v_pinned, v_hidden;
  perform realtime.send(
    jsonb_build_object('conversation_id', p_conversation, 'pinned', v_pinned, 'hidden', v_hidden),
    'conversation.state', public.member_topic(v_uid), true);
end;
$function$
;
