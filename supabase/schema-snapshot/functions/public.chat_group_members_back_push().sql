CREATE OR REPLACE FUNCTION public.chat_group_members_back_push()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
begin
  perform public.push_enqueue(new.member_id, 'group_added', new.added_by, new.conversation_id);
  return null;
end;
$function$
;
