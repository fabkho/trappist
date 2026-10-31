CREATE OR REPLACE FUNCTION public.share_phone(p_conversation uuid, p_client_id uuid)
 RETURNS messages
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_phone text;
  v_row public.messages;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  -- No number goes into a group (D14). Told only to a member of it: to anybody else the group is not there.
  if exists (select 1 from public.conversations c where c.id = p_conversation and c.kind = 'group') then
    if public.conversation_writable(p_conversation) then
      raise exception 'message_phone_group' using errcode = 'check_violation';
    end if;
    raise exception 'message_conversation_unavailable' using errcode = 'check_violation';
  end if;

  -- A retry of a share that went through returns it, even if she has since
  -- removed the number.
  select * into v_row from public.messages
   where sender_id = v_uid and client_id = p_client_id and kind = 'phone_share'
     and conversation_id = p_conversation;
  if found then
    return v_row;
  end if;

  select phone into v_phone from public.member_phones where profile_id = v_uid;
  if v_phone is null then
    -- Only for a conversation she may write into: nobody else learns from
    -- this whether she has a number stored.
    if public.conversation_partner(p_conversation) is null then
      raise exception 'message_conversation_unavailable' using errcode = 'check_violation';
    end if;
    raise exception 'phone_missing' using errcode = 'check_violation';
  end if;

  return public.post_message(p_conversation, 'phone_share', v_phone, p_client_id);
end;
$function$
;
