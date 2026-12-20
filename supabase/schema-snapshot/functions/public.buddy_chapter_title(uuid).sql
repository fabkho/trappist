CREATE OR REPLACE FUNCTION public.buddy_chapter_title(p_chapter uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_conversation uuid;
  v_title text;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  select b.conversation_id, case when c.kind = 'end' then 'Das ganze Buch' else c.title end into v_conversation, v_title
    from public.buddy_read_chapters c join public.buddy_reads b on b.id = c.buddy_read_id
   where c.id = p_chapter;
  if v_conversation is null or not public.group_member_active(v_conversation, v_uid)
     or exists (select 1 from public.chat_groups g
                 where g.conversation_id = v_conversation and g.visibility = 'public') then
    raise exception 'buddy_chapter_unavailable' using errcode = 'check_violation';
  end if;
  return v_title;
end;
$function$
;
