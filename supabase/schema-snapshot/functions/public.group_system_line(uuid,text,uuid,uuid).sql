CREATE OR REPLACE FUNCTION public.group_system_line(p_conversation uuid, p_key text, p_actor uuid, p_subject uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
begin
  perform pg_advisory_xact_lock(hashtextextended('message_conversation:' || p_conversation::text, 0));
  insert into public.messages (conversation_id, sender_id, kind, body, actor_id, subject_id, created_at)
  values (p_conversation, null, 'system', p_key, p_actor, p_subject,
          greatest(clock_timestamp(),
                   (select max(m.created_at) + interval '1 microsecond'
                      from public.messages m where m.conversation_id = p_conversation)));
end;
$function$
;
