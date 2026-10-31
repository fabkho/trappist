CREATE OR REPLACE FUNCTION public.messages_push()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v public.conversations;
  v_media text := case when new.kind = 'media' then new.media_kind
                       when new.kind = 'book' then 'book_' || (new.book ->> 'status') end;
begin
  if new.sender_id is null or new.kind = 'system' then
    return null;
  end if;
  begin
    select * into v from public.conversations where id = new.conversation_id;
    if v.kind = 'group' then
      if new.chapter_id is not null then
        if new.reply_to is not null then
          perform public.push_enqueue_many(
            array(select r.sender_id from public.messages r
                   where r.id = new.reply_to and r.chapter_id = new.chapter_id and r.sender_id is not null),
            'chapter_reply', new.sender_id, new.conversation_id, null, null, new.id);
        end if;
        return null;
      end if;
      perform public.push_enqueue_many(
        array(select m.member_id from public.chat_group_members m
               where m.conversation_id = new.conversation_id and m.left_at is null and m.member_id <> new.sender_id),
        'group_message', new.sender_id, new.conversation_id, v_media, null, new.id);
      return null;
    end if;
    perform public.push_enqueue(
      case when v.member_a = new.sender_id then v.member_b
           when v.member_b = new.sender_id then v.member_a end,
      'message', new.sender_id, new.conversation_id, v_media);
  exception when others then
    raise warning 'push: message % not queued: %', new.id, sqlerrm;
  end;
  return null;
end;
$function$
;
