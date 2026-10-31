CREATE OR REPLACE FUNCTION public.add_buddy_chapter(p_buddy_read uuid, p_title text DEFAULT NULL::text, p_before uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_read public.buddy_reads;
  v_n integer;
  v_pos integer;
  v_k integer;
  v_title text := nullif(btrim(coalesce(p_title, ''), E' \t\n\r'), '');
  v_id uuid;
begin
  v_read := public.buddy_read_manage(p_buddy_read);
  if v_read.status = 'archived' then
    raise exception 'buddy_read_archived' using errcode = 'check_violation';
  end if;
  select count(*)::integer into v_n from public.buddy_read_chapters c where c.buddy_read_id = p_buddy_read and c.kind = 'chapter';
  if v_n >= 100 then
    raise exception 'buddy_chapters_invalid' using errcode = 'check_violation';
  end if;

  if p_before is null then
    v_pos := v_n + 1;
    -- The next number after the numbered ones („Kapitel 1–2“ counts as 2), not the count: a „Prolog“ is no chapter 1. Up to four
    -- digits: a title may be renamed to „Kapitel 99999999999“, which is no number to count on (and would overflow an integer).
    select coalesce(max(substring(c.title from '([0-9]+)$')::integer), v_n) + 1 into v_k
      from public.buddy_read_chapters c
     where c.buddy_read_id = p_buddy_read and c.kind = 'chapter' and c.title ~ '^Kapitel [0-9]{1,4}(–[0-9]{1,4})?$';
    v_title := coalesce(v_title, 'Kapitel ' || v_k);
  else
    select c.position into v_pos from public.buddy_read_chapters c where c.id = p_before and c.buddy_read_id = p_buddy_read;
    if not found then
      raise exception 'buddy_chapter_unavailable' using errcode = 'check_violation';
    end if;
    if v_title is null then
      raise exception 'buddy_chapters_invalid' using errcode = 'check_violation';
    end if;
  end if;
  if char_length(v_title) > 120 then
    raise exception 'buddy_chapters_invalid' using errcode = 'check_violation';
  end if;

  -- One statement: the chapter in front of which it goes, and every later one, one down („Das ganze Buch“ with them).
  update public.buddy_read_chapters c set position = c.position + 1 where c.buddy_read_id = p_buddy_read and c.position >= v_pos;
  -- Her marker stays on her chapter: the ones at or beyond the new position move with it (see the header).
  update public.buddy_read_marks k set read_through = k.read_through + 1, updated_at = now()
   where k.buddy_read_id = p_buddy_read and k.read_through >= v_pos;
  if not exists (select 1 from public.buddy_read_chapters c where c.buddy_read_id = p_buddy_read and c.kind = 'end') then
    insert into public.buddy_read_chapters (buddy_read_id, position, kind, title)
    values (p_buddy_read, v_pos + 1, 'end', 'Das ganze Buch');
  end if;
  insert into public.buddy_read_chapters (buddy_read_id, position, kind, title)
  values (p_buddy_read, v_pos, 'chapter', v_title)
  returning id into v_id;
  update public.buddy_reads b set chapters_from = coalesce(b.chapters_from, 'count') where b.id = p_buddy_read;
  perform public.buddy_read_changed(p_buddy_read);
  return v_id;
end;
$function$
;
