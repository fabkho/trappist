CREATE OR REPLACE FUNCTION public.remove_buddy_chapter(p_chapter uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_ch public.buddy_read_chapters;
  v_read public.buddy_reads;
begin
  select c.* into v_ch from public.buddy_read_chapters c where c.id = p_chapter;
  if not found then
    raise exception 'buddy_chapter_unavailable' using errcode = 'check_violation';
  end if;
  v_read := public.buddy_read_manage(v_ch.buddy_read_id);
  if v_read.status = 'archived' then
    raise exception 'buddy_read_archived' using errcode = 'check_violation';
  end if;
  select c.* into v_ch from public.buddy_read_chapters c where c.id = p_chapter for update;
  if not found then
    raise exception 'buddy_chapter_unavailable' using errcode = 'check_violation';
  end if;
  if v_ch.kind = 'end' then
    raise exception 'buddy_chapters_invalid' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.messages m where m.chapter_id = p_chapter) then
    raise exception 'buddy_chapter_has_comments' using errcode = 'check_violation';
  end if;

  delete from public.buddy_read_chapters c where c.id = p_chapter;
  update public.buddy_read_chapters c set position = c.position - 1
   where c.buddy_read_id = v_ch.buddy_read_id and c.position > v_ch.position;
  update public.buddy_read_marks k set read_through = k.read_through - 1, updated_at = now()
   where k.buddy_read_id = v_ch.buddy_read_id and k.read_through >= v_ch.position;
  perform public.buddy_read_changed(v_ch.buddy_read_id);
end;
$function$
;
