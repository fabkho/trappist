CREATE OR REPLACE FUNCTION public.push_enqueue(p_recipient uuid, p_kind text, p_actor uuid, p_conversation uuid, p_media text DEFAULT NULL::text, p_post uuid DEFAULT NULL::uuid, p_comment uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
begin
  if public.push_wanted(p_recipient, p_actor, p_kind, p_post, p_conversation) then
    insert into public.push_events (recipient, kind, actor, conversation_id, media, post_id, comment_id)
    values (p_recipient, p_kind, p_actor, p_conversation, p_media, p_post, p_comment);
  end if;
exception when others then
  raise warning 'push: % for % not queued: %', p_kind, p_recipient, sqlerrm;
end;
$function$
;
