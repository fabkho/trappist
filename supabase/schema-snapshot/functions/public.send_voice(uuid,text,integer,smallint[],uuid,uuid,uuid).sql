CREATE OR REPLACE FUNCTION public.send_voice(p_conversation uuid, p_path text, p_duration_ms integer, p_peaks smallint[], p_client_id uuid, p_reply_to uuid DEFAULT NULL::uuid, p_chapter uuid DEFAULT NULL::uuid)
 RETURNS messages
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_row public.messages;
  v_mime text;
  v_size bigint;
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

  if p_chapter is not null then
    raise exception 'message_chapter_kind' using errcode = 'check_violation';
  end if;
  if p_duration_ms is null or p_duration_ms not between 1 and 120000 then
    raise exception 'media_duration_invalid' using errcode = 'check_violation';
  end if;
  if p_peaks is not null
     and (cardinality(p_peaks) not between 1 and 48 or 0 > any (p_peaks) or 100 < any (p_peaks)) then
    raise exception 'media_peaks_invalid' using errcode = 'check_violation';
  end if;
  -- In this conversation's folder, hers, and a name the bucket's rules make.
  if p_path is null
     or p_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(m4a|webm|ogg)$'
     or public.chat_media_conversation(p_path) is distinct from p_conversation
     or split_part(p_path, '/', 2) <> v_uid::text then
    raise exception 'media_path_invalid' using errcode = 'check_violation';
  end if;

  select o.metadata ->> 'mimetype', coalesce((o.metadata ->> 'size')::bigint, 0) into v_mime, v_size
    from storage.objects o
   where o.bucket_id = 'chat-media' and o.name = p_path;
  if not found then
    raise exception 'media_missing' using errcode = 'check_violation';
  end if;
  if v_size > 3 * 1024 * 1024 then
    raise exception 'media_too_large' using errcode = 'check_violation';
  end if;
  -- The real type, said by the extension and by the object alike.
  if v_mime is distinct from (case right(p_path, 4)
                                when '.m4a' then 'audio/mp4'
                                when 'webm' then 'audio/webm'
                                when '.ogg' then 'audio/ogg' end) then
    raise exception 'media_type_invalid' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.messages m where m.media_path = p_path) then
    raise exception 'media_path_invalid' using errcode = 'check_violation';
  end if;

  return public.post_message(p_conversation, 'media', '', p_client_id, 'voice', p_path, null, null, null,
                             p_duration_ms, p_peaks, p_reply_to => p_reply_to);
end;
$function$
;
