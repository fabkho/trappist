CREATE OR REPLACE FUNCTION public.conversation_writable(p_conversation uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select coalesce((select case when c.kind = 'group'
                               then public.group_member_active(c.id, auth.uid())
                               else public.conversation_partner(c.id) is not null end
                     from public.conversations c
                    where c.id = p_conversation), false);
$function$
;
