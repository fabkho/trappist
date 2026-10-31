CREATE OR REPLACE FUNCTION public.conversation_messages(p_conversation uuid, p_before timestamp with time zone DEFAULT NULL::timestamp with time zone, p_limit integer DEFAULT 50, p_after timestamp with time zone DEFAULT NULL::timestamp with time zone, p_chapter uuid DEFAULT NULL::uuid)
 RETURNS SETOF messages
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 200);
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  if exists (select 1 from public.conversations c where c.id = p_conversation and c.kind = 'group') then
    if not public.group_member_active(p_conversation, auth.uid()) then
      raise exception 'message_conversation_unavailable' using errcode = 'check_violation';
    end if;
    if p_chapter is not null and not public.group_chapter_of(p_conversation, p_chapter) then
      raise exception 'buddy_chapter_unavailable' using errcode = 'check_violation';
    end if;
    return query
      select (public.message_as_read(g)).*
        from public.group_messages_readable(p_conversation, null, p_before, p_after, v_limit, p_chapter => p_chapter) g;
    return;
  end if;

  if p_chapter is not null then
    raise exception 'buddy_chapter_unavailable' using errcode = 'check_violation';
  end if;
  if not public.conversation_party(p_conversation) then
    raise exception 'message_conversation_unavailable' using errcode = 'check_violation';
  end if;

  return query
    select * from public.messages m
     where m.conversation_id = p_conversation
       and (p_before is null or m.created_at < p_before)
       and (p_after is null or m.created_at > p_after)
     order by m.created_at desc, m.id desc
     limit v_limit;
end;
$function$
;
