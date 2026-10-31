CREATE OR REPLACE FUNCTION public.connections_open_conversation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_id uuid;
begin
  update public.conversations
     set connection_id = new.id
   where kind = 'host' and connection_id is null
     and member_a = least(new.requester_id, new.addressee_id)
     and member_b = greatest(new.requester_id, new.addressee_id)
  returning id into v_id;

  if v_id is null then
    insert into public.conversations (connection_id, member_a, member_b, created_at, last_message_at)
    values (new.id, least(new.requester_id, new.addressee_id), greatest(new.requester_id, new.addressee_id),
            coalesce(new.responded_at, now()), coalesce(new.responded_at, now()))
    on conflict (connection_id) do nothing
    returning id into v_id;
  end if;

  if v_id is not null then
    insert into public.messages (conversation_id, sender_id, kind, body, created_at)
    values (v_id, null, 'system', 'connected',
            greatest(coalesce(new.responded_at, now()),
                     (select max(m.created_at) + interval '1 microsecond'
                        from public.messages m where m.conversation_id = v_id)));
  end if;
  return null;
end;
$function$
;
