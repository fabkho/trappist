CREATE OR REPLACE FUNCTION public.admin_group_stats()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
begin
  perform public.require_admin();
  -- Existing groups and reads only: a deleted group takes its reads with it, and nothing keeps a count of it.
  return jsonb_build_object(
    'groups', (select count(*)::int from public.chat_groups),
    'groups_last_30_days', (select count(*)::int from public.chat_groups g where g.created_at >= now() - interval '30 days'),
    'buddy_reads_started', (select count(*)::int from public.buddy_reads),
    'buddy_reads_finished', (select count(*)::int from public.buddy_reads b where b.finished_at is not null));
end;
$function$
;
