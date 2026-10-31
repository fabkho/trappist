CREATE OR REPLACE FUNCTION public.admin_connection_pairs()
 RETURNS TABLE(member_id uuid, other_id uuid, since timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select s.member_id, s.other_id, s.since
    from (
      select c.requester_id as member_id, c.addressee_id as other_id, coalesce(c.responded_at, c.created_at) as since
        from public.connections c where c.status = 'accepted'
      union all
      select c.addressee_id, c.requester_id, coalesce(c.responded_at, c.created_at)
        from public.connections c where c.status = 'accepted'
    ) s
    join public.accounts am on am.id = s.member_id and am.banned_at is null
    join public.accounts ao on ao.id = s.other_id and ao.banned_at is null;
$function$
;
