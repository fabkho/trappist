CREATE OR REPLACE FUNCTION public.set_group_notify(p_conversation uuid, p_notify boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if public.profile_hidden(v_uid) then
    raise exception 'group_member_hidden' using errcode = 'check_violation';
  end if;
  if not public.group_member_active(p_conversation, v_uid) then
    raise exception 'group_unavailable' using errcode = 'check_violation';
  end if;

  update public.chat_group_members m
     set notify = coalesce(p_notify, true)
   where m.conversation_id = p_conversation and m.member_id = v_uid and m.left_at is null;
end;
$function$
;
