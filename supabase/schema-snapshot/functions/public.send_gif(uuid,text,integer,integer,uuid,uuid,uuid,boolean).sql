CREATE OR REPLACE FUNCTION public.send_gif(p_conversation uuid, p_url text, p_width integer, p_height integer, p_client_id uuid, p_reply_to uuid DEFAULT NULL::uuid, p_chapter uuid DEFAULT NULL::uuid, p_spoiler boolean DEFAULT false)
 RETURNS messages
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_row public.messages;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  -- A retry after a lost answer: the same row, before any other rule.
  select * into v_row from public.messages where sender_id = v_uid and client_id = p_client_id;
  if found then
    if v_row.conversation_id <> p_conversation or v_row.kind <> 'media' then
      raise exception 'message_client_id_reused' using errcode = 'unique_violation';
    end if;
    return v_row;
  end if;

  if p_width is null or p_height is null or p_width not between 1 and 10000 or p_height not between 1 and 10000 then
    raise exception 'media_size_invalid' using errcode = 'check_violation';
  end if;
  if p_url is null
     or char_length(p_url) > 500
     or p_url !~ '^https://static[0-9]*\.klipy\.com/[A-Za-z0-9._~%/+=?&-]+$' then
    raise exception 'media_url_invalid' using errcode = 'check_violation';
  end if;

  return public.post_message(p_conversation, 'media', '', p_client_id, 'gif', null, p_width, p_height, p_url,
                             p_reply_to => p_reply_to, p_chapter => p_chapter, p_spoiler => p_spoiler);
end;
$function$
;
