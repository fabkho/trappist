CREATE OR REPLACE FUNCTION public.conversation_with(p_member uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select v.id
    from public.conversations v
   where v.member_a = least(auth.uid(), p_member)
     and v.member_b = greatest(auth.uid(), p_member)
     and public.conversation_party(v.id)
   order by (v.kind = 'connection') desc, v.created_at
   limit 1;
$function$
;
