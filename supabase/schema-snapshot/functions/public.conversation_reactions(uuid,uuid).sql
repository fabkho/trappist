CREATE OR REPLACE FUNCTION public.conversation_reactions(p_conversation uuid, p_chapter uuid DEFAULT NULL::uuid)
 RETURNS TABLE(message_id uuid, account_id uuid, emoji text, created_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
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
      select r.message_id, r.account_id, r.emoji, r.created_at
        from public.group_messages_readable(p_conversation, p_chapter => p_chapter) m
        join public.message_reactions r on r.message_id = m.id
       where r.account_id in (select v from public.group_visible_members(p_conversation) v)
       order by r.created_at, r.message_id;
    return;
  end if;

  if p_chapter is not null then
    raise exception 'buddy_chapter_unavailable' using errcode = 'check_violation';
  end if;
  if not public.conversation_party(p_conversation) then
    raise exception 'message_conversation_unavailable' using errcode = 'check_violation';
  end if;
  return query
    select r.message_id, r.account_id, r.emoji, r.created_at
      from public.messages m
      join public.message_reactions r on r.message_id = m.id
     where m.conversation_id = p_conversation
     order by r.created_at, r.message_id;
end;
$function$
;
