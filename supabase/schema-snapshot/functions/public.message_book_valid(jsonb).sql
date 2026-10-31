CREATE OR REPLACE FUNCTION public.message_book_valid(b jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 IMMUTABLE PARALLEL SAFE
AS $function$
declare
  v_status text;
  v_page integer;
  v_pages integer;
begin
  if b is null or jsonb_typeof(b) <> 'object' then
    return false;
  end if;
  if exists (select 1 from jsonb_object_keys(b) k
              where k not in ('status', 'title', 'author', 'cover', 'isbn', 'progress_page', 'page_count',
                              'rating', 'verdict', 'quote', 'quote_page', 'chapter_id')) then
    return false;
  end if;

  if jsonb_typeof(b -> 'status') is distinct from 'string' then
    return false;
  end if;
  v_status := b ->> 'status';
  if v_status not in ('reading', 'finished', 'quote') then
    return false;
  end if;

  -- the book
  if jsonb_typeof(b -> 'title') is distinct from 'string' or char_length(b ->> 'title') not between 1 and 200 then
    return false;
  end if;
  if coalesce(jsonb_typeof(b -> 'author'), 'null') <> 'null'
     and (jsonb_typeof(b -> 'author') <> 'string' or char_length(b ->> 'author') not between 1 and 200) then
    return false;
  end if;
  if coalesce(jsonb_typeof(b -> 'cover'), 'null') <> 'null'
     and (jsonb_typeof(b -> 'cover') <> 'string' or b ->> 'cover' !~ '^books/[0-9a-f]{32}\.(jpg|png|webp)$') then
    return false;
  end if;
  if coalesce(jsonb_typeof(b -> 'isbn'), 'null') <> 'null'
     and (jsonb_typeof(b -> 'isbn') <> 'string' or b ->> 'isbn' !~ '^([0-9]{13}|[0-9]{9}[0-9Xx])$') then
    return false;
  end if;

  -- reading: the page, and of how many
  if coalesce(jsonb_typeof(b -> 'progress_page'), 'null') <> 'null' then
    if v_status <> 'reading' or jsonb_typeof(b -> 'progress_page') <> 'number'
       or b ->> 'progress_page' !~ '^[0-9]{1,5}$' then
      return false;
    end if;
    v_page := (b ->> 'progress_page')::integer;
    if v_page not between 1 and 10000 then
      return false;
    end if;
  end if;
  if coalesce(jsonb_typeof(b -> 'page_count'), 'null') <> 'null' then
    if v_status <> 'reading' or v_page is null or jsonb_typeof(b -> 'page_count') <> 'number'
       or b ->> 'page_count' !~ '^[0-9]{1,5}$' then
      return false;
    end if;
    v_pages := (b ->> 'page_count')::integer;
    if v_pages not between 1 and 10000 or v_page > v_pages then
      return false;
    end if;
  end if;

  -- finished: stars and one line
  if coalesce(jsonb_typeof(b -> 'rating'), 'null') <> 'null'
     and (v_status <> 'finished' or jsonb_typeof(b -> 'rating') <> 'number' or b ->> 'rating' !~ '^[1-5]$') then
    return false;
  end if;
  if coalesce(jsonb_typeof(b -> 'verdict'), 'null') <> 'null'
     and (v_status <> 'finished' or jsonb_typeof(b -> 'verdict') <> 'string'
          or char_length(b ->> 'verdict') not between 1 and 140) then
    return false;
  end if;

  -- quote: the passage (required) and its page
  if v_status = 'quote' then
    if jsonb_typeof(b -> 'quote') is distinct from 'string' or char_length(b ->> 'quote') not between 1 and 400 then
      return false;
    end if;
  elsif coalesce(jsonb_typeof(b -> 'quote'), 'null') <> 'null' then
    return false;
  end if;
  if coalesce(jsonb_typeof(b -> 'quote_page'), 'null') <> 'null'
     and (v_status <> 'quote' or jsonb_typeof(b -> 'quote_page') <> 'number'
          or b ->> 'quote_page' !~ '^[0-9]{1,5}$' or (b ->> 'quote_page')::integer not between 1 and 10000) then
    return false;
  end if;

  -- a chapter of a buddy read it points at (any status)
  if coalesce(jsonb_typeof(b -> 'chapter_id'), 'null') <> 'null'
     and (jsonb_typeof(b -> 'chapter_id') <> 'string'
          or b ->> 'chapter_id' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
    return false;
  end if;

  return true;
end;
$function$
;
