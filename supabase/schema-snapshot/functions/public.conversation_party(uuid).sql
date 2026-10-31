CREATE OR REPLACE FUNCTION public.conversation_party(p_conversation uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select public.conversation_partner(p_conversation) is not null
      or exists (select 1 from public.conversations v
                  where v.id = p_conversation
                    and auth.uid() in (v.member_a, v.member_b)
                    and public.conversation_departed(v)
                    and not public.is_banned(auth.uid()));
$function$
;
