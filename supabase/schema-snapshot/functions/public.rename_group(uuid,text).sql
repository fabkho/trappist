CREATE OR REPLACE FUNCTION public.rename_group(p_conversation uuid, p_title text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_title text := btrim(coalesce(p_title, ''), E' \t\n\r');
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  perform public.group_lock(p_conversation);
  v_role := public.group_active_role(p_conversation, v_uid);
  if v_role is null then
    raise exception 'group_unavailable' using errcode = 'check_violation';
  end if;
  if v_role <> 'admin' then
    raise exception 'group_not_admin' using errcode = 'check_violation';
  end if;
  if char_length(v_title) not between 1 and 60 then
    raise exception 'group_title_invalid' using errcode = 'check_violation';
  end if;

  -- The same name again says nothing.
  update public.chat_groups g set title = v_title
   where g.conversation_id = p_conversation and g.title is distinct from v_title;
  if found then
    perform public.group_system_line(p_conversation, 'group_renamed', v_uid, null);
    perform public.group_changed(p_conversation);
  end if;
  return v_title;
end;
$function$
;
