CREATE OR REPLACE FUNCTION public.message_reactions_broadcast()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  r public.message_reactions := coalesce(new, old);
  v public.conversations;
  v_message public.messages;
  v_payload jsonb;
  v_member uuid;
begin
  select m.* into v_message from public.messages m where m.id = r.message_id;
  select c.* into v from public.conversations c where c.id = v_message.conversation_id;
  if v.id is null then
    return null;
  end if;
  v_payload := jsonb_build_object(
    'message_id', r.message_id,
    'conversation_id', v.id,
    'account_id', r.account_id,
    'emoji', case when tg_op = 'DELETE' then null else r.emoji end,
    'created_at', case when tg_op = 'DELETE' then now() else r.created_at end);
  if v.kind = 'group' then
    for v_member in
      select t from public.group_recipients(v.id, array[r.account_id, v_message.sender_id],
                                                         case when v_message.chapter_id is null then v_message.created_at end) t
    loop
      perform realtime.send(
        case when v_message.chapter_id is null then v_payload
             else v_payload || jsonb_build_object('chapter_id', v_message.chapter_id) end,
        case when v_message.chapter_id is null then 'message.reaction' else 'chapter.message.reaction' end,
        public.member_topic(v_member), true);
    end loop;
    return null;
  end if;
  if v.member_a is not null and v.member_b is not null and public.blocked_between(v.member_a, v.member_b) then
    return null;
  end if;
  if v.member_a is not null then
    perform realtime.send(v_payload, 'message.reaction', public.member_topic(v.member_a), true);
  end if;
  if v.member_b is not null then
    perform realtime.send(v_payload, 'message.reaction', public.member_topic(v.member_b), true);
  end if;
  return null;
end;
$function$
;
