CREATE OR REPLACE FUNCTION public.chat_groups_call_gone()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
begin
  if exists (select 1 from public.conversations c where c.id = new.conversation_id) then
    perform public.group_system_line(new.conversation_id, 'call_gone', null, null);
  end if;
  return null;
exception when foreign_key_violation then
  return null;
end;
$function$
;
