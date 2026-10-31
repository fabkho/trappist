CREATE OR REPLACE FUNCTION public.push_enqueue_many(p_recipients uuid[], p_kind text, p_actor uuid, p_conversation uuid, p_media text DEFAULT NULL::text, p_post uuid DEFAULT NULL::uuid, p_message uuid DEFAULT NULL::uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_n integer;
begin
  insert into public.push_events (recipient, kind, actor, conversation_id, media, post_id, message_id)
  select r, p_kind, p_actor, p_conversation, p_media, p_post, p_message
    from unnest(p_recipients) as t(r)
   where public.push_wanted(r, p_actor, p_kind, p_post, p_conversation);
  get diagnostics v_n = row_count;
  return v_n;
exception when others then
  raise warning 'push: % for % recipients not queued: %', p_kind, cardinality(p_recipients), sqlerrm;
  return 0;
end;
$function$
;
