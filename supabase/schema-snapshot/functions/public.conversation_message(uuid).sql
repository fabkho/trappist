CREATE OR REPLACE FUNCTION public.conversation_message(p_id uuid)
 RETURNS SETOF messages
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_conversation uuid;
  v_kind text;
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_id is null then
    return;
  end if;

  select m.conversation_id, c.kind into v_conversation, v_kind
    from public.messages m
    join public.conversations c on c.id = m.conversation_id
   where m.id = p_id;
  if v_conversation is null then
    return;
  end if;

  if v_kind = 'group' then
    return query select (public.message_as_read(g)).*
                   from public.group_messages_readable(v_conversation, p_id, p_one => true, p_with_chapters => true) g;
  else
    return query select m.* from public.messages m
                  where m.id = p_id and public.conversation_party(m.conversation_id);
  end if;
end;
$function$
;
