CREATE OR REPLACE FUNCTION public.buddy_read_started_line(p_conversation uuid, p_actor uuid, p_buddy_read uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
begin
  perform pg_advisory_xact_lock(hashtextextended('message_conversation:' || p_conversation::text, 0));
  insert into public.messages (conversation_id, sender_id, kind, body, actor_id, buddy_read_id, created_at)
  values (p_conversation, null, 'system', 'buddy_read_started', p_actor, p_buddy_read,
          greatest(clock_timestamp(),
                   (select max(m.created_at) + interval '1 microsecond'
                      from public.messages m where m.conversation_id = p_conversation)));
end;
$function$
;
