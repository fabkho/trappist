CREATE OR REPLACE FUNCTION public.chat_media_readable(p_name text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select coalesce((
    select case when c.kind = 'group' then
             public.group_member_active(c.id, auth.uid())
             and (split_part(p_name, '/', 2) = auth.uid()::text
                  or exists (select 1 from public.messages m
                               cross join lateral public.group_messages_readable(c.id, m.id, p_one => true, p_with_chapters => true) r
                              where m.media_path = p_name and m.conversation_id = c.id))
           else coalesce(public.conversation_party(c.id), false) end
      from public.conversations c
     where c.id = public.chat_media_conversation(p_name)), false);
$function$
;
