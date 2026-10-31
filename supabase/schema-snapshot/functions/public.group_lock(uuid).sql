CREATE OR REPLACE FUNCTION public.group_lock(p_conversation uuid)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select pg_advisory_xact_lock(hashtextextended('chat_group:' || p_conversation::text, 0));
$function$
;
