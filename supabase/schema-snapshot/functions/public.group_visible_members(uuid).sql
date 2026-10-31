CREATE OR REPLACE FUNCTION public.group_visible_members(p_conversation uuid)
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select m.member_id from public.chat_group_members m
   where m.conversation_id = p_conversation
     and public.visible_between(auth.uid(), m.member_id)
     and (m.member_id = auth.uid() or not public.profile_hidden(m.member_id));
$function$
;
