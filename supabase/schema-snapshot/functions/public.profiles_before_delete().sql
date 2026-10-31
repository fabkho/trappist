CREATE OR REPLACE FUNCTION public.profiles_before_delete()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_id uuid;
  v_group record;
begin
  -- Her groups first. Her membership goes with her (cascade) and her messages stay anonymised, but a group she was
  -- the last admin of gets one (the longest member), and a group left with nobody is deleted (its messages and files
  -- through the trash and the sweep). The others' lists are told.
  for v_group in select m.conversation_id from public.chat_group_members m
                  where m.member_id = old.id and m.left_at is null loop
    perform public.group_lock(v_group.conversation_id);
    if not exists (select 1 from public.chat_group_members m
                    where m.conversation_id = v_group.conversation_id and m.left_at is null and m.member_id <> old.id
                      and exists (select 1 from public.profiles p where p.id = m.member_id)) then
      delete from public.conversations where id = v_group.conversation_id;
    else
      perform public.group_stand_in(v_group.conversation_id, old.id);
      perform public.group_changed(v_group.conversation_id, '{}', old.id);
    end if;
  end loop;

  delete from public.conversations v
   where old.id in (v.member_a, v.member_b)
     and (public.conversation_departed(v) or public.blocked_between(v.member_a, v.member_b));

  update public.messages
     set sender_id = null,
         body = case when kind = 'phone_share' then '' else body end,
         media_path = null
   where sender_id = old.id;

  for v_id in select c.id from public.feed_comments c where c.author_id = old.id and c.parent_id is not null loop
    perform public.feed_comment_remove(v_id, true);
  end loop;
  for v_id in select c.id from public.feed_comments c where c.author_id = old.id and c.parent_id is null loop
    perform public.feed_comment_remove(v_id, true);
  end loop;
  return old;
end;
$function$
;
