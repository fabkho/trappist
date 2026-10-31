CREATE OR REPLACE FUNCTION public.conversation_departed(v conversations)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select v.kind <> 'group'
     and (v.member_a is null or v.member_b is null or (v.kind = 'connection' and v.connection_id is null));
$function$
;
