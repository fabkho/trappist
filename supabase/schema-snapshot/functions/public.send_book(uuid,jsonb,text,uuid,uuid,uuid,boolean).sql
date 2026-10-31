CREATE OR REPLACE FUNCTION public.send_book(p_conversation uuid, p_book jsonb, p_body text, p_client_id uuid, p_reply_to uuid DEFAULT NULL::uuid, p_chapter uuid DEFAULT NULL::uuid, p_spoiler boolean DEFAULT false)
 RETURNS messages
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_row public.messages;
  v_book jsonb;
  v_body text := btrim(coalesce(p_body, ''), E' \t\n\r');
  v_key text;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  -- A retry after a lost answer: the same row, before any other rule.
  select * into v_row from public.messages where sender_id = v_uid and client_id = p_client_id;
  if found then
    if v_row.conversation_id <> p_conversation or v_row.kind <> 'book' then
      raise exception 'message_client_id_reused' using errcode = 'unique_violation';
    end if;
    return v_row;
  end if;

  if char_length(v_body) > 2000 then
    raise exception 'message_too_long' using errcode = 'check_violation';
  end if;
  if p_book is null or jsonb_typeof(p_book) <> 'object' then
    raise exception 'message_book_invalid' using errcode = 'check_violation';
  end if;

  v_book := jsonb_strip_nulls(p_book);
  foreach v_key in array array['title', 'author', 'verdict', 'quote'] loop
    if jsonb_typeof(v_book -> v_key) = 'string' then
      v_book := jsonb_set(v_book, array[v_key], to_jsonb(btrim(v_book ->> v_key, E' \t\n\r')));
    end if;
  end loop;
  -- an empty author or verdict is none
  foreach v_key in array array['author', 'verdict'] loop
    if v_book ->> v_key = '' then
      v_book := v_book - v_key;
    end if;
  end loop;
  -- the ISBN as the Feed keeps it: digits and X only (the search may send it with hyphens)
  if jsonb_typeof(v_book -> 'isbn') = 'string' then
    v_key := regexp_replace(v_book ->> 'isbn', '[^0-9Xx]', '', 'g');
    v_book := case when v_key = '' then v_book - 'isbn' else jsonb_set(v_book, '{isbn}', to_jsonb(v_key)) end;
  end if;
  if not public.message_book_valid(v_book) then
    raise exception 'message_book_invalid' using errcode = 'check_violation';
  end if;

  if p_chapter is not null then
    -- The chapter is on the message; the payload points nowhere else.
    if v_book ? 'chapter_id' then
      raise exception 'message_book_invalid' using errcode = 'check_violation';
    end if;
  elsif v_book ? 'chapter_id' then
    if not exists (select 1 from public.buddy_read_chapters c
                     join public.buddy_reads b on b.id = c.buddy_read_id
                    where c.id = (v_book ->> 'chapter_id')::uuid
                      and b.conversation_id = p_conversation
                      and ((b.book_isbn is not null and b.book_isbn = v_book ->> 'isbn')
                           or (lower(btrim(b.book_title)) = lower(btrim(v_book ->> 'title'))
                               and lower(btrim(coalesce(b.book_author, ''))) = lower(btrim(coalesce(v_book ->> 'author', '')))))) then
      raise exception 'message_book_chapter_invalid' using errcode = 'check_violation';
    end if;
  end if;

  return public.post_message(p_conversation, 'book', v_body, p_client_id, p_reply_to => p_reply_to, p_book => v_book,
                             p_chapter => p_chapter, p_spoiler => p_spoiler);
end;
$function$
;
