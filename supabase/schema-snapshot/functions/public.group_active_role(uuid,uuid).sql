CREATE OR REPLACE FUNCTION public.group_active_role(p_conversation uuid, p_member uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select m.role from public.chat_group_members m
   where m.conversation_id = p_conversation
     and m.member_id = p_member
     and public.group_member_active(m.conversation_id, m.member_id);
$function$
;
