CREATE OR REPLACE FUNCTION public.communities()
 RETURNS TABLE(conversation_id uuid, title text, description text, photo_path text, member_count integer, created_at timestamp with time zone, last_message_at timestamp with time zone, joined boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if not public.profile_is_complete(v_uid) or public.is_banned(v_uid) then
    raise exception 'group_not_allowed' using errcode = 'check_violation';
  end if;
  if public.profile_hidden(v_uid) then
    raise exception 'group_member_hidden' using errcode = 'check_violation';
  end if;

  return query
  select x.conversation_id, x.title, x.description, x.photo_path, x.member_count,
         x.created_at, x.last_message_at, x.joined
    from (
      select g.conversation_id,
             g.title,
             g.description,
             g.photo_path,
             (select count(*)::int from public.chat_group_members m
               where m.conversation_id = g.conversation_id and m.left_at is null) as member_count,
             g.created_at,
             (select max(lm.created_at) from public.messages lm
               where lm.conversation_id = g.conversation_id) as last_message_at,
             exists (select 1 from public.chat_group_members m
                      where m.conversation_id = g.conversation_id and m.member_id = v_uid
                        and m.left_at is null) as joined
        from public.chat_groups g
       where g.visibility = 'public') x
   order by x.joined desc, x.last_message_at desc nulls last, x.created_at desc, x.conversation_id;
end;
$function$
;
