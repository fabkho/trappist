CREATE OR REPLACE FUNCTION public.group_rate_used(p_member uuid, p_kind text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
begin
  perform pg_advisory_xact_lock(hashtextextended('chat_group_rate:' || p_member::text, 0));
  delete from public.chat_group_rate_log l where l.actor_id = p_member and l.created_at < now() - interval '24 hours';
  return coalesce((select sum(l.n) from public.chat_group_rate_log l
                    where l.actor_id = p_member and l.kind = p_kind), 0)::integer;
end;
$function$
;
