CREATE OR REPLACE FUNCTION public.messages_broadcast_new()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v public.conversations;
  v_member uuid;
begin
  select * into v from public.conversations where id = new.conversation_id;
  if v.id is null then
    return null;
  end if;
  if v.kind = 'group' then
    for v_member in
      select r from public.group_recipients(new.conversation_id, array[new.sender_id, new.actor_id, new.subject_id]) r
    loop
      perform realtime.send(to_jsonb(new), case when new.chapter_id is null then 'message.new' else 'chapter.message.new' end,
                          public.member_topic(v_member), true);
    end loop;
    return null;
  end if;
  if v.member_a is not null and v.member_b is not null and public.blocked_between(v.member_a, v.member_b) then
    return null;
  end if;
  if v.member_a is not null then
    perform realtime.send(to_jsonb(new), 'message.new', public.member_topic(v.member_a), true);
  end if;
  if v.member_b is not null then
    perform realtime.send(to_jsonb(new), 'message.new', public.member_topic(v.member_b), true);
  end if;
  return null;
end;
$function$
;
