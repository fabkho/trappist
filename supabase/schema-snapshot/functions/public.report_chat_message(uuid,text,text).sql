CREATE OR REPLACE FUNCTION public.report_chat_message(p_message uuid, p_reason text, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_note text := nullif(btrim(coalesce(p_note, ''), E' \t\n\r'), '');
  v_conversation uuid;
  v_msg public.messages;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_reason is null
     or p_reason not in ('belaestigung', 'spam', 'unangemessen', 'fake', 'sonstiges') then
    raise exception 'report_reason_invalid' using errcode = 'check_violation';
  end if;
  if char_length(v_note) > 1000 then
    raise exception 'report_note_too_long' using errcode = 'check_violation';
  end if;

  select m.conversation_id into v_conversation
    from public.messages m
    join public.conversations c on c.id = m.conversation_id and c.kind = 'group'
   where m.id = p_message;
  if v_conversation is not null then
    select g.* into v_msg from public.group_messages_readable(v_conversation, p_message, p_one => true, p_with_chapters => true) g;
  end if;
  if v_msg.id is null or v_msg.kind = 'system' or v_msg.sender_id is null or v_msg.hidden_at is not null then
    raise exception 'report_message_unavailable' using errcode = 'check_violation';
  end if;
  if v_msg.sender_id = v_uid then
    raise exception 'report_self' using errcode = 'check_violation';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('report_reporter:' || v_uid::text, 0));
  if (select count(*) from public.reports
       where reporter_id = v_uid and created_at > now() - interval '24 hours') >= 5 then
    raise exception 'report_rate_limited' using errcode = 'check_violation';
  end if;

  insert into public.reports (reporter_id, reported_id, reason, note, conversation_id, message_id, excerpt, item_kind)
  values (v_uid, v_msg.sender_id, p_reason, v_note, v_conversation, v_msg.id,
          nullif(left(concat_ws(E'\n', public.chapter_label(v_msg.chapter_id), public.message_excerpt(v_msg)), 2000), ''), 'message');
end;
$function$
;
