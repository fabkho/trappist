CREATE OR REPLACE FUNCTION public.message_reaction_allowed(p_message uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select exists (select 1 from public.messages m
                   join public.conversations c on c.id = m.conversation_id
                  where m.id = p_message
                    and m.kind <> 'system'
                    and case when c.kind = 'group'
                             then exists (select 1 from public.group_messages_readable(c.id, m.id, p_one => true, p_with_chapters => true))
                                  and not exists (select 1 from public.buddy_read_chapters ch
                                                    join public.buddy_reads b on b.id = ch.buddy_read_id
                                                   where ch.id = m.chapter_id and b.status = 'archived')
                             else public.conversation_partner(c.id) is not null end);
$function$
;
