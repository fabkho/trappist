CREATE OR REPLACE FUNCTION public.chat_group_members_added_push()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
begin
  insert into public.push_events (recipient, kind, actor, conversation_id)
  select n.member_id, 'group_added', n.added_by, n.conversation_id
    from new_rows n
   where n.added_by is not null
     and n.left_at is null
     and public.push_wanted(n.member_id, n.added_by, 'group_added', null, n.conversation_id);
  return null;
exception when others then
  raise warning 'push: group_added not queued: %', sqlerrm;
  return null;
end;
$function$
;
