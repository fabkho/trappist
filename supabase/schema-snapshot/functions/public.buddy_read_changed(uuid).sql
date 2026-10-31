CREATE OR REPLACE FUNCTION public.buddy_read_changed(p_buddy_read uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_conversation uuid;
  v_member uuid;
begin
  select b.conversation_id into v_conversation from public.buddy_reads b where b.id = p_buddy_read;
  if v_conversation is null then
    return;
  end if;
  for v_member in select r from public.group_recipients(v_conversation, array[]::uuid[]) r loop
    perform realtime.send(jsonb_build_object('buddy_read_id', p_buddy_read, 'conversation_id', v_conversation),
                          'buddy_read.changed', public.member_topic(v_member), true);
  end loop;
end;
$function$
;
