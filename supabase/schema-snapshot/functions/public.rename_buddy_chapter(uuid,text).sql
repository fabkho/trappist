CREATE OR REPLACE FUNCTION public.rename_buddy_chapter(p_chapter uuid, p_title text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_read_id uuid;
  v_read public.buddy_reads;
  v_title text := btrim(coalesce(p_title, ''), E' \t\n\r');
begin
  select c.buddy_read_id into v_read_id from public.buddy_read_chapters c where c.id = p_chapter;
  if v_read_id is null then
    raise exception 'buddy_chapter_unavailable' using errcode = 'check_violation';
  end if;
  v_read := public.buddy_read_manage(v_read_id);
  if v_read.status = 'archived' then
    raise exception 'buddy_read_archived' using errcode = 'check_violation';
  end if;
  if char_length(v_title) not between 1 and 120 then
    raise exception 'buddy_chapters_invalid' using errcode = 'check_violation';
  end if;
  update public.buddy_read_chapters c set title = v_title where c.id = p_chapter and c.title is distinct from v_title;
  if found then
    perform public.buddy_read_changed(v_read_id);
  end if;
  return v_title;
end;
$function$
;
