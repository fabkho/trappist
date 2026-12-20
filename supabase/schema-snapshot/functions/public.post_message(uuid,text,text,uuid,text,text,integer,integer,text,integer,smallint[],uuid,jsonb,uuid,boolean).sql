CREATE OR REPLACE FUNCTION public.post_message(p_conversation uuid, p_kind text, p_body text, p_client_id uuid, p_media_kind text DEFAULT NULL::text, p_media_path text DEFAULT NULL::text, p_media_width integer DEFAULT NULL::integer, p_media_height integer DEFAULT NULL::integer, p_media_url text DEFAULT NULL::text, p_media_duration_ms integer DEFAULT NULL::integer, p_media_peaks smallint[] DEFAULT NULL::smallint[], p_reply_to uuid DEFAULT NULL::uuid, p_book jsonb DEFAULT NULL::jsonb, p_chapter uuid DEFAULT NULL::uuid, p_spoiler boolean DEFAULT false)
 RETURNS messages
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_row public.messages;
  v_status text;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_client_id is null then
    raise exception 'message_client_id_required' using errcode = 'check_violation';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('message_sender:' || v_uid::text, 0));

  select * into v_row from public.messages where sender_id = v_uid and client_id = p_client_id;
  if found then
    if v_row.conversation_id <> p_conversation or v_row.kind <> p_kind then
      raise exception 'message_client_id_reused' using errcode = 'unique_violation';
    end if;
    return v_row;
  end if;

  if not public.conversation_writable(p_conversation) then
    raise exception 'message_conversation_unavailable' using errcode = 'check_violation';
  end if;

  -- The conversation's lock, then the gate again: an admin removing her (or a member leaving) holds this lock until the
  -- change is committed (group_system_line), so a message that passed the gate while it was still running waits here and
  -- is refused, not written after the member is gone. The first look spares a stranger a place in the queue.
  perform pg_advisory_xact_lock(hashtextextended('message_conversation:' || p_conversation::text, 0));
  if not public.conversation_writable(p_conversation) then
    raise exception 'message_conversation_unavailable' using errcode = 'check_violation';
  end if;

  if p_chapter is not null then
    -- The read first, then its chapter (the order the admins take them in: no deadlock with a division or a removal).
    select b.status into v_status
      from public.buddy_reads b
     where b.id = (select c.buddy_read_id from public.buddy_read_chapters c where c.id = p_chapter)
       and b.conversation_id = p_conversation
       and not exists (select 1 from public.chat_groups g
                        where g.conversation_id = b.conversation_id and g.visibility = 'public')
       for share;
    if v_status is not null then
      perform 1 from public.buddy_read_chapters c where c.id = p_chapter for share;
      if not found then
        v_status := null;
      end if;
    end if;
    if v_status is null then
      raise exception 'message_chapter_unavailable' using errcode = 'check_violation';
    end if;
    if v_status = 'archived' then
      raise exception 'buddy_read_archived' using errcode = 'check_violation';
    end if;
    if not (p_kind = 'text'
            or (p_kind = 'media'
                and ((p_media_kind = 'image' and p_media_path is not null)
                     or (p_media_kind = 'gif' and p_media_url is not null)))
            or (p_kind = 'book' and p_book ->> 'status' = 'quote')) then
      raise exception 'message_chapter_kind' using errcode = 'check_violation';
    end if;
  elsif p_spoiler then
    raise exception 'message_spoiler_unavailable' using errcode = 'check_violation';
  end if;

  -- The message she answers has to be one of this conversation's: a quote never
  -- reaches across conversations (nor at a message that is not there at all). In a
  -- group also one she may read: not before her window, not by a member across a block,
  -- and inside the same place: a chapter's reply answers a comment of that chapter, the chat's one a message of the chat.
  if p_reply_to is not null
     and not (case when exists (select 1 from public.conversations c where c.id = p_conversation and c.kind = 'group')
                   then exists (select 1 from public.group_messages_readable(p_conversation, p_reply_to, p_one => true,
                                                                              p_chapter => p_chapter))
                   else exists (select 1 from public.messages m
                                 where m.id = p_reply_to and m.conversation_id = p_conversation) end) then
    raise exception 'message_reply_unavailable' using errcode = 'check_violation';
  end if;

  if (select count(*) from public.messages
       where sender_id = v_uid and created_at > now() - interval '1 minute') >= 30 then
    raise exception 'message_rate_limited' using errcode = 'check_violation';
  end if;

  insert into public.messages (conversation_id, sender_id, kind, body, client_id, created_at,
                               media_kind, media_path, media_width, media_height, media_url,
                               media_duration_ms, media_peaks, reply_to, book, chapter_id, spoiler)
  values (p_conversation, v_uid, p_kind, p_body, p_client_id,
          greatest(clock_timestamp(),
                   (select max(m.created_at) + interval '1 microsecond'
                      from public.messages m where m.conversation_id = p_conversation)),
          p_media_kind, p_media_path, p_media_width, p_media_height, p_media_url,
          p_media_duration_ms, p_media_peaks, p_reply_to, p_book, p_chapter, coalesce(p_spoiler, false))
  returning * into v_row;
  return v_row;
end;
$function$
;
