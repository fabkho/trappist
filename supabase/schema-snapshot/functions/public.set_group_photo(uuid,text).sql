CREATE OR REPLACE FUNCTION public.set_group_photo(p_conversation uuid, p_path text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_face text;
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

  if p_path is not null then
    -- The photo's own name in this group's folder (not a face), uploaded together with its face, and nobody's yet.
    if public.group_photo_conversation(p_path) is distinct from p_conversation or p_path ~ '-256\.jpg$' then
      raise exception 'group_photo_invalid' using errcode = 'check_violation';
    end if;
    v_face := regexp_replace(p_path, '\.jpg$', '-256.jpg');
    if (select count(*) from storage.objects o
         where o.bucket_id = 'chat-group-photos' and o.name in (p_path, v_face)) <> 2 then
      raise exception 'group_photo_missing' using errcode = 'check_violation';
    end if;
    if exists (select 1 from public.chat_groups g where g.photo_path = p_path and g.conversation_id <> p_conversation) then
      raise exception 'group_photo_invalid' using errcode = 'check_violation';
    end if;
  end if;

  -- The same picture again says nothing.
  update public.chat_groups g set photo_path = p_path
   where g.conversation_id = p_conversation and g.photo_path is distinct from p_path;
  if found then
    perform public.group_system_line(p_conversation, 'group_photo', v_uid, null);
    perform public.group_changed(p_conversation);
  end if;
  return p_path;
end;
$function$
;
