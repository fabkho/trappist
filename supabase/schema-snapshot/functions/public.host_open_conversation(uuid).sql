CREATE OR REPLACE FUNCTION public.host_open_conversation(p_member uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.accounts where id = v_uid and is_host and banned_at is null) then
    raise exception 'host_only' using errcode = 'insufficient_privilege';
  end if;
  if not public.profile_is_complete(v_uid) then
    raise exception 'host_profile_incomplete' using errcode = 'check_violation';
  end if;
  -- Herself, unfinished, gone, banned, or a block either way: all the same.
  if p_member is null or p_member = v_uid
     or not public.visible_between(v_uid, p_member)
     or not public.visible_between(p_member, v_uid) then
    raise exception 'host_member_unavailable' using errcode = 'check_violation';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(
    'host_conversation:' || least(v_uid, p_member)::text || greatest(v_uid, p_member)::text, 0));

  -- Idempotent: the conversation the two already have, connected or not.
  select v.id into v_id
    from public.conversations v
   where v.member_a = least(v_uid, p_member) and v.member_b = greatest(v_uid, p_member)
     and public.conversation_partner(v.id) is not null
   order by (v.kind = 'connection') desc, v.created_at
   limit 1;
  if v_id is not null then
    return v_id;
  end if;

  insert into public.conversations (kind, member_a, member_b)
  values ('host', least(v_uid, p_member), greatest(v_uid, p_member))
  returning id into v_id;

  insert into public.messages (conversation_id, sender_id, kind, body)
  values (v_id, null, 'system', 'host_opened');

  return v_id;
end;
$function$
;
