CREATE OR REPLACE FUNCTION public.finish_buddy_read(p_buddy_read uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_read public.buddy_reads;
begin
  v_read := public.buddy_read_manage(p_buddy_read);
  if v_read.status = 'active' then
    update public.buddy_reads b set status = 'finished', finished_at = now() where b.id = p_buddy_read;
    perform public.buddy_read_changed(p_buddy_read);
  elsif v_read.status = 'archived' then
    raise exception 'buddy_read_archived' using errcode = 'check_violation';
  end if;
end;
$function$
;
