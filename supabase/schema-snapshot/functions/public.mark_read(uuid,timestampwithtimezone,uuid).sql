CREATE OR REPLACE FUNCTION public.mark_read(p_conversation uuid, p_up_to timestamp with time zone DEFAULT NULL::timestamp with time zone, p_chapter uuid DEFAULT NULL::uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_now timestamptz := clock_timestamp();
  v_count integer;
  v_old timestamptz;
  v_to timestamptz;
  v_joined timestamptz;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  if exists (select 1 from public.conversations c where c.id = p_conversation and c.kind = 'group') then
    if not public.group_member_active(p_conversation, v_uid) then
      raise exception 'message_conversation_unavailable' using errcode = 'check_violation';
    end if;

    if p_chapter is not null then
      if not public.group_chapter_of(p_conversation, p_chapter) then
        raise exception 'buddy_chapter_unavailable' using errcode = 'check_violation';
      end if;
      select m.joined_at into v_joined from public.chat_group_members m
       where m.conversation_id = p_conversation and m.member_id = v_uid;
      v_to := least(coalesce(p_up_to, v_now), v_now);
      select c.last_read_at into v_old from public.buddy_read_cursors c
       where c.chapter_id = p_chapter and c.member_id = v_uid
         for update;
      if v_old is not null and v_to <= v_old then
        return 0;
      end if;
      insert into public.buddy_read_cursors as c (chapter_id, member_id, last_read_at)
      values (p_chapter, v_uid, v_to)
      on conflict (chapter_id, member_id) do update set last_read_at = greatest(c.last_read_at, excluded.last_read_at);
      select count(*)::integer into v_count
        from public.group_messages_readable(p_conversation, null, null, coalesce(v_old, v_joined), p_chapter => p_chapter) r
       where r.created_at <= v_to
         and r.sender_id is distinct from v_uid;
      if v_count > 0 then
        perform realtime.send(
          jsonb_build_object('conversation_id', p_conversation, 'chapter_id', p_chapter, 'reader_id', v_uid,
                             'up_to', v_to, 'read_at', v_now),
          'chapter.message.read', public.member_topic(v_uid), true);
      end if;
      return v_count;
    end if;

    select m.last_read_at into v_old from public.chat_group_members m
     where m.conversation_id = p_conversation and m.member_id = v_uid
       for update;
    v_to := least(coalesce(p_up_to, v_now), v_now);
    if v_old is not null and v_to <= v_old then
      return 0;
    end if;
    update public.chat_group_members m
       set last_read_at = greatest(m.last_read_at, v_to)
     where m.conversation_id = p_conversation and m.member_id = v_uid;
    select count(*)::integer into v_count
      from public.group_messages_readable(p_conversation, null, null, v_old) r
     where r.created_at <= v_to
       and r.kind <> 'system'
       and r.sender_id is distinct from v_uid;
    -- Her other devices clear their unread count: message.read to her own topic, nobody else's (no receipts, D9), when she
    -- read something new (a cursor that only moved forward over nothing is no news).
    if v_count > 0 then
      perform realtime.send(
        jsonb_build_object('conversation_id', p_conversation, 'reader_id', v_uid, 'up_to', v_to, 'read_at', v_now),
        'message.read', public.member_topic(v_uid), true);
    end if;
    return v_count;
  end if;

  if p_chapter is not null then
    raise exception 'buddy_chapter_unavailable' using errcode = 'check_violation';
  end if;

  -- Reading, not writing: also in a departed conversation.
  if not public.conversation_party(p_conversation) then
    raise exception 'message_conversation_unavailable' using errcode = 'check_violation';
  end if;

  -- The other member's messages only (anonymised ones included): never her
  -- own, never a system line.
  update public.messages
     set read_at = v_now
   where conversation_id = p_conversation
     and kind <> 'system'
     and sender_id is distinct from v_uid
     and read_at is null
     and created_at <= coalesce(p_up_to, v_now);
  get diagnostics v_count = row_count;
  return v_count;
end;
$function$
;
