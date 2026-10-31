CREATE OR REPLACE FUNCTION public.set_buddy_chapters(p_buddy_read uuid, p_from text, p_count integer DEFAULT NULL::integer, p_per integer DEFAULT NULL::integer, p_page_count integer DEFAULT NULL::integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_read public.buddy_reads;
  v_per integer;
  v_n integer;
  v_i integer;
  v_a integer;
  v_b integer;
begin
  v_read := public.buddy_read_manage(p_buddy_read);
  if v_read.status = 'archived' then
    raise exception 'buddy_read_archived' using errcode = 'check_violation';
  end if;
  if p_from is null or p_from not in ('count', 'pages') then
    raise exception 'buddy_chapters_invalid' using errcode = 'check_violation';
  end if;

  if p_from = 'count' then
    v_per := coalesce(p_per, 1);
    if p_count is null or p_count not between 1 and 100 or v_per not between 1 and 5 then
      raise exception 'buddy_chapters_invalid' using errcode = 'check_violation';
    end if;
    v_n := ceil(p_count::numeric / v_per)::integer;
  else
    v_per := coalesce(p_per, 50);
    if p_page_count is null or p_page_count not between 1 and 10000 or v_per not between 1 and 10000 then
      raise exception 'buddy_chapters_invalid' using errcode = 'check_violation';
    end if;
    v_n := ceil(p_page_count::numeric / v_per)::integer;
    if v_n > 100 then
      raise exception 'buddy_chapters_invalid' using errcode = 'check_violation';
    end if;
  end if;

  -- The division changes only while nobody has written in a chapter (the read's row is locked: a comment is posted under a
  -- share lock on it, so none slips in between this look and the delete).
  if exists (select 1 from public.messages m
               join public.buddy_read_chapters c on c.id = m.chapter_id
              where c.buddy_read_id = p_buddy_read) then
    raise exception 'buddy_chapters_locked' using errcode = 'check_violation';
  end if;

  delete from public.buddy_read_chapters c where c.buddy_read_id = p_buddy_read;
  for v_i in 1..v_n loop
    if p_from = 'count' then
      v_a := (v_i - 1) * v_per + 1;
      v_b := least(v_i * v_per, p_count);
      insert into public.buddy_read_chapters (buddy_read_id, position, kind, title)
      values (p_buddy_read, v_i, 'chapter',
              case when v_a = v_b then 'Kapitel ' || v_a else 'Kapitel ' || v_a || '–' || v_b end);
    else
      insert into public.buddy_read_chapters (buddy_read_id, position, kind, title, start_page, end_page)
      values (p_buddy_read, v_i, 'chapter', 'Kapitel ' || v_i,
              (v_i - 1) * v_per + 1, least(v_i * v_per, p_page_count));
    end if;
  end loop;
  insert into public.buddy_read_chapters (buddy_read_id, position, kind, title)
  values (p_buddy_read, v_n + 1, 'end', 'Das ganze Buch');

  update public.buddy_reads b set chapters_from = p_from where b.id = p_buddy_read;
  update public.buddy_read_marks k set read_through = v_n, updated_at = now()
   where k.buddy_read_id = p_buddy_read and k.read_through > v_n;
  perform public.buddy_read_changed(p_buddy_read);
  return v_n;
end;
$function$
;
