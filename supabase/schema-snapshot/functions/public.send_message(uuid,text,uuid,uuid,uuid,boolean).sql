CREATE OR REPLACE FUNCTION public.send_message(p_conversation uuid, p_body text, p_client_id uuid, p_reply_to uuid DEFAULT NULL::uuid, p_chapter uuid DEFAULT NULL::uuid, p_spoiler boolean DEFAULT false)
 RETURNS messages
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_body text := btrim(coalesce(p_body, ''), E' \t\n\r');
begin
  if v_body = '' then
    raise exception 'message_empty' using errcode = 'check_violation';
  end if;
  if char_length(v_body) > 2000 then
    raise exception 'message_too_long' using errcode = 'check_violation';
  end if;
  return public.post_message(p_conversation, 'text', v_body, p_client_id, p_reply_to => p_reply_to,
                             p_chapter => p_chapter, p_spoiler => p_spoiler);
end;
$function$
;
