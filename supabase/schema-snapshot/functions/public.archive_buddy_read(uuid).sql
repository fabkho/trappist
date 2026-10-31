CREATE OR REPLACE FUNCTION public.archive_buddy_read(p_buddy_read uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_read public.buddy_reads;
begin
  v_read := public.buddy_read_manage(p_buddy_read);
  if v_read.status <> 'archived' then
    update public.buddy_reads b
       set status = 'archived', archived_at = now(), finished_at = coalesce(b.finished_at, now())
     where b.id = p_buddy_read;
    perform public.buddy_read_changed(p_buddy_read);
  end if;
end;
$function$
;
