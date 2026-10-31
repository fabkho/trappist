CREATE OR REPLACE FUNCTION public.send_media(p_conversation uuid, p_kind text, p_path text, p_width integer, p_height integer, p_client_id uuid, p_reply_to uuid DEFAULT NULL::uuid, p_chapter uuid DEFAULT NULL::uuid, p_spoiler boolean DEFAULT false)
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

  if p_kind is null or p_kind not in ('image', 'gif') then
    raise exception 'media_kind_unknown' using errcode = 'check_violation';
  end if;
  if p_chapter is not null and p_kind <> 'image' then
    raise exception 'message_chapter_kind' using errcode = 'check_violation';
  end if;
  if p_width is null or p_height is null or p_width not between 1 and 10000 or p_height not between 1 and 10000 then
    raise exception 'media_size_invalid' using errcode = 'check_violation';
  end if;
  -- In this conversation's folder, hers, and a name the bucket's rules make.
  if p_path is null
     or p_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|webp|gif)$'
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
  if v_size > 2 * 1024 * 1024 then
    raise exception 'media_too_large' using errcode = 'check_violation';
  end if;
  if (p_kind = 'gif' and v_mime is distinct from 'image/gif')
     or (p_kind = 'image' and v_mime not in ('image/jpeg', 'image/webp')) then
    raise exception 'media_type_invalid' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.messages m where m.media_path = p_path) then
    raise exception 'media_path_invalid' using errcode = 'check_violation';
  end if;

  return public.post_message(p_conversation, 'media', '', p_client_id, p_kind, p_path, p_width, p_height,
                             p_reply_to => p_reply_to, p_chapter => p_chapter, p_spoiler => p_spoiler);
end;
$function$
;
