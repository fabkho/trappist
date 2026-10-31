CREATE OR REPLACE FUNCTION public.connection_view(c connections, p_viewer uuid)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select case
    when c.id is null then 'none'
    when c.status = 'accepted' then 'connected'
    when c.requester_id = p_viewer then
      case when c.status = 'declined' and c.withdrawn_at is not null then 'none' else 'requested' end
    when c.addressee_id = p_viewer then
      case when c.status = 'pending' then 'incoming' else 'none' end
    else 'none'
  end;
$function$
;
