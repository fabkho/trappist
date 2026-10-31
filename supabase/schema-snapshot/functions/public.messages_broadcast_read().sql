CREATE OR REPLACE FUNCTION public.messages_broadcast_read()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  r record;
  v_payload jsonb;
begin
  -- One event per conversation and statement, however many rows mark_read() touched.
  for r in
    select n.conversation_id, max(n.created_at) as up_to, max(n.read_at) as read_at,
           v.member_a, v.member_b,
           -- Whoever did not write them read them; in a departed conversation
           -- (anonymised sender) the member who is left.
           (array_agg(case when n.sender_id is not null and n.sender_id = v.member_a then v.member_b
                           when n.sender_id is not null and n.sender_id = v.member_b then v.member_a
                           else coalesce(v.member_a, v.member_b) end))[1] as reader_id
      from new_rows n
      join old_rows o on o.id = n.id
      join public.conversations v on v.id = n.conversation_id
     where o.read_at is null and n.read_at is not null
     group by n.conversation_id, v.member_a, v.member_b
  loop
    if r.member_a is not null and r.member_b is not null and public.blocked_between(r.member_a, r.member_b) then
      continue;
    end if;
    v_payload := jsonb_build_object('conversation_id', r.conversation_id, 'reader_id', r.reader_id,
                                    'up_to', r.up_to, 'read_at', r.read_at);
    if r.member_a is not null then
      perform realtime.send(v_payload, 'message.read', public.member_topic(r.member_a), true);
    end if;
    if r.member_b is not null then
      perform realtime.send(v_payload, 'message.read', public.member_topic(r.member_b), true);
    end if;
  end loop;
  return null;
end;
$function$
;
