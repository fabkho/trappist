CREATE OR REPLACE FUNCTION public.group_chapter_of(p_conversation uuid, p_chapter uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select exists (select 1 from public.buddy_read_chapters c
                   join public.buddy_reads b on b.id = c.buddy_read_id
                   join public.chat_groups g on g.conversation_id = b.conversation_id
                  where c.id = p_chapter and b.conversation_id = p_conversation
                    and g.visibility <> 'public');
$function$
;
