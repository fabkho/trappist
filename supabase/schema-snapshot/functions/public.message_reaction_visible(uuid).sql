CREATE OR REPLACE FUNCTION public.message_reaction_visible(p_message uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select exists (select 1 from public.messages m
                  where m.id = p_message and public.conversation_party(m.conversation_id));
$function$
;
