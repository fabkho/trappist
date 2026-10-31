CREATE OR REPLACE FUNCTION public.message_hidden_changed(p_message messages)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_member uuid;
begin
  for v_member in
    select r from public.group_recipients(p_message.conversation_id, array[p_message.sender_id],
                                                case when p_message.chapter_id is null then p_message.created_at end) r
  loop
    perform realtime.send(
      jsonb_build_object('conversation_id', p_message.conversation_id, 'message_id', p_message.id,
                         'sender_id', p_message.sender_id, 'hidden', p_message.hidden_at is not null),
      'message.hidden', public.member_topic(v_member), true);
  end loop;
end;
$function$
;
