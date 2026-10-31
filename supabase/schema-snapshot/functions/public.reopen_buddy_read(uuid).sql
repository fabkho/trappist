CREATE OR REPLACE FUNCTION public.reopen_buddy_read(p_buddy_read uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_read public.buddy_reads;
begin
  v_read := public.buddy_read_manage(p_buddy_read);
  if v_read.status <> 'active' then
    if (select count(*) from public.buddy_reads b
         where b.conversation_id = v_read.conversation_id and b.status = 'active') >= 3 then
      raise exception 'buddy_read_limit' using errcode = 'check_violation';
    end if;
    update public.buddy_reads b set status = 'active', finished_at = null, archived_at = null where b.id = p_buddy_read;
    perform public.buddy_read_changed(p_buddy_read);
  end if;
end;
$function$
;
