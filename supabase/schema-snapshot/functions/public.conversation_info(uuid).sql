CREATE OR REPLACE FUNCTION public.conversation_info(p_conversation uuid)
 RETURNS TABLE(conversation_id uuid, member_id uuid, name text, avatar_path text, updated_at timestamp with time zone, is_host boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select v.id, p.id, p.name, p.avatar_path, p.updated_at, coalesce(a.is_host, false)
    from public.conversations v
    left join public.profiles p on p.id = public.conversation_partner(v.id)
    left join public.accounts a on a.id = p.id
   where v.id = p_conversation
     and public.conversation_party(v.id);
$function$
;
