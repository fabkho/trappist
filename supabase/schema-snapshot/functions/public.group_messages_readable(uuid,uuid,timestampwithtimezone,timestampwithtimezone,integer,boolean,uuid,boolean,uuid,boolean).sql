CREATE OR REPLACE FUNCTION public.group_messages_readable(p_conversation uuid, p_message uuid DEFAULT NULL::uuid, p_before timestamp with time zone DEFAULT NULL::timestamp with time zone, p_after timestamp with time zone DEFAULT NULL::timestamp with time zone, p_limit integer DEFAULT NULL::integer, p_one boolean DEFAULT false, p_not_by uuid DEFAULT NULL::uuid, p_no_system boolean DEFAULT false, p_chapter uuid DEFAULT NULL::uuid, p_with_chapters boolean DEFAULT false)
 RETURNS SETOF messages
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  with me as materialized (
    select m.joined_at, g.history
      from public.chat_group_members m
      join public.chat_groups g on g.conversation_id = m.conversation_id
     where m.conversation_id = p_conversation
       and m.member_id = auth.uid()
       and public.group_member_active(m.conversation_id, m.member_id)
  ),
  seen as materialized (
    select v as id from public.group_visible_members(p_conversation) v
  )
  select msg.*
    from public.messages msg
    join me on true
   where msg.conversation_id = p_conversation
     and (not p_one or msg.id = p_message)
     and (p_not_by is null or msg.sender_id is distinct from p_not_by)
     and (not p_no_system or msg.kind <> 'system')
     and (p_before is null or msg.created_at < p_before)
     and (p_after is null or msg.created_at > p_after)
     and case when p_chapter is not null then msg.chapter_id = p_chapter
              when p_with_chapters then true
              else msg.chapter_id is null end
     and (me.history = 'all' or msg.created_at >= me.joined_at or msg.chapter_id is not null)
     and (msg.sender_id is null or msg.sender_id in (select id from seen))
     and (msg.kind <> 'system'
          or ((msg.actor_id is null or msg.actor_id in (select id from seen))
              and (msg.subject_id is null or msg.subject_id in (select id from seen))))
   order by msg.created_at desc, msg.id desc
   limit p_limit;
$function$
;
