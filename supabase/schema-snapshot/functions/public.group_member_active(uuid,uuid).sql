CREATE OR REPLACE FUNCTION public.group_member_active(p_conversation uuid, p_member uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select exists (select 1 from public.chat_group_members m
                  where m.conversation_id = p_conversation
                    and m.member_id = p_member
                    and m.left_at is null
                    and public.profile_is_complete(m.member_id)
                    and not public.is_banned(m.member_id));
$function$
;
