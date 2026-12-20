CREATE OR REPLACE FUNCTION public.set_buddy_mark(p_buddy_read uuid, p_read_through integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_read public.buddy_reads;
  v_n integer;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  select * into v_read from public.buddy_reads b where b.id = p_buddy_read;
  if not found or not public.group_member_active(v_read.conversation_id, v_uid) then
    raise exception 'buddy_read_unavailable' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.chat_groups g
              where g.conversation_id = v_read.conversation_id and g.visibility = 'public') then
    raise exception 'community_not_allowed' using errcode = 'check_violation';
  end if;
  -- Under a share lock on the read: an archive that commits first is seen, one that comes later waits.
  select * into v_read from public.buddy_reads b where b.id = p_buddy_read for share;
  if v_read.status = 'archived' then
    raise exception 'buddy_read_archived' using errcode = 'check_violation';
  end if;
  select count(*)::integer into v_n from public.buddy_read_chapters c where c.buddy_read_id = p_buddy_read and c.kind = 'chapter';
  if p_read_through is null or p_read_through not between 0 and v_n then
    raise exception 'buddy_mark_invalid' using errcode = 'check_violation';
  end if;

  insert into public.buddy_read_marks as k (buddy_read_id, member_id, read_through)
  values (p_buddy_read, v_uid, p_read_through)
  on conflict (buddy_read_id, member_id) do update set read_through = excluded.read_through, updated_at = now()
   where k.read_through is distinct from excluded.read_through;
  if found then
    perform public.buddy_read_changed(p_buddy_read);
  end if;
  return p_read_through;
end;
$function$
;
