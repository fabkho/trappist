CREATE OR REPLACE FUNCTION public.buddy_book_clean(p_book jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_book jsonb;
  v_key text;
begin
  if p_book is null or jsonb_typeof(p_book) <> 'object'
     or (p_book - 'title' - 'author' - 'cover' - 'isbn') <> '{}'::jsonb then
    raise exception 'buddy_read_book_invalid' using errcode = 'check_violation';
  end if;
  v_book := jsonb_strip_nulls(p_book);
  foreach v_key in array array['title', 'author'] loop
    if jsonb_typeof(v_book -> v_key) = 'string' then
      v_book := jsonb_set(v_book, array[v_key], to_jsonb(btrim(v_book ->> v_key, E' \t\n\r')));
    end if;
  end loop;
  if v_book ->> 'author' = '' then
    v_book := v_book - 'author';
  end if;
  if jsonb_typeof(v_book -> 'isbn') = 'string' then
    v_key := regexp_replace(v_book ->> 'isbn', '[^0-9Xx]', '', 'g');
    v_book := case when v_key = '' then v_book - 'isbn' else jsonb_set(v_book, '{isbn}', to_jsonb(v_key)) end;
  end if;
  if not public.message_book_valid(v_book || '{"status": "reading"}'::jsonb) then
    raise exception 'buddy_read_book_invalid' using errcode = 'check_violation';
  end if;
  return v_book;
end;
$function$
;
