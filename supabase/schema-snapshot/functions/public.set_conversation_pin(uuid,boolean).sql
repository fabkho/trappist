CREATE OR REPLACE FUNCTION public.set_conversation_pin(p_conversation uuid, p_pinned boolean)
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
  elsif not public.conversation_party(p_conversation) then
    raise exception 'message_conversation_unavailable' using errcode = 'check_violation';
  end if;

  if coalesce(p_pinned, false) then
    insert into public.conversation_states (member_id, conversation_id, pinned_at)
    values (v_uid, p_conversation, now())
    on conflict (member_id, conversation_id) do update
      set pinned_at = excluded.pinned_at;
  else
    delete from public.conversation_states s
     where s.member_id = v_uid and s.conversation_id = p_conversation
       and s.hidden_at is null;
    update public.conversation_states s
       set pinned_at = null
     where s.member_id = v_uid and s.conversation_id = p_conversation;
  end if;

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
