CREATE OR REPLACE FUNCTION public.conversation_partner(p_conversation uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select case when v.member_a = auth.uid() then v.member_b else v.member_a end
    from public.conversations v
    left join public.connections c on c.id = v.connection_id
   where v.id = p_conversation
     and auth.uid() in (v.member_a, v.member_b)
     and not public.conversation_departed(v)
     and (v.kind = 'host' or c.status = 'accepted')
     and public.visible_between(v.member_a, v.member_b)
     and public.visible_between(v.member_b, v.member_a);
$function$
;
