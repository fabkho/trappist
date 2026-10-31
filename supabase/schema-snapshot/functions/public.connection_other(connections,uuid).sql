CREATE OR REPLACE FUNCTION public.connection_other(c connections, p_member uuid)
 RETURNS uuid
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select case when c.requester_id = p_member then c.addressee_id
              when c.addressee_id = p_member then c.requester_id end;
$function$
;
