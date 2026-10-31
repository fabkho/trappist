CREATE OR REPLACE FUNCTION public.set_group_mute(p_conversation uuid, p_until timestamp with time zone)
 RETURNS timestamp with time zone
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
  if p_until is not null and p_until <= now() then
    raise exception 'group_mute_invalid' using errcode = 'check_violation';
  end if;
  if not public.group_member_active(p_conversation, v_uid) then
    raise exception 'group_unavailable' using errcode = 'check_violation';
  end if;
  update public.chat_group_members
     set muted_until = p_until
   where conversation_id = p_conversation and member_id = v_uid;
  return p_until;
end;
$function$
;
