CREATE OR REPLACE FUNCTION public.admin_log_entries(p_limit integer DEFAULT 50, p_before timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS TABLE(id bigint, at timestamp with time zone, actor_id uuid, actor_name text, action text, target_id uuid, target_label text, detail jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
begin
  perform public.require_admin();
  return query
    select l.id, l.at, l.actor_id, coalesce(public.account_label(l.actor_id), l.actor_label),
           l.action, l.target_id, l.target_label, l.detail
      from public.admin_log l
     where p_before is null or l.at < p_before
     order by l.at desc, l.id desc
     limit least(greatest(coalesce(p_limit, 50), 1), 200);
end;
$function$
;
