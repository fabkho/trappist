CREATE OR REPLACE FUNCTION public.create_post(p_client_id uuid, p_kind text, p_visibility text, p_body text, p_images jsonb DEFAULT NULL::jsonb, p_poll jsonb DEFAULT NULL::jsonb, p_book jsonb DEFAULT NULL::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_body text := nullif(btrim(coalesce(p_body, ''), E' \t\n\r'), '');
  v_images jsonb := case when p_images is null or jsonb_typeof(p_images) = 'null' then '[]'::jsonb else p_images end;
  v_count integer;
  v_item jsonb;
  v_path text;
  v_kind text;
  v_mime text;
  v_id uuid;
  v_i integer;
  v_w integer;
  v_h integer;
  v_question text;
  v_multi boolean := false;
  v_ends timestamptz;
  v_opts jsonb;
  v_opt jsonb;
  v_label text;
  v_title text;
  v_oauthor text;
  v_cover text;
  v_keys text[] := '{}';
  v_key text;
  v_book jsonb;
  v_status text;
  v_btitle text;
  v_bauthor text;
  v_bcover text;
  v_bisbn text;
  v_bblurb text;
  v_ppage integer;
  v_pcount integer;
  v_rating integer;
  v_verdict text;
  v_starts date;
  v_quote text;
  v_qpage integer;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if not public.member_visible(v_uid) then
    raise exception 'feed_not_allowed' using errcode = 'insufficient_privilege';
  end if;
  if public.profile_hidden(v_uid) then
    raise exception 'feed_author_hidden' using errcode = 'check_violation';
  end if;
  if p_client_id is null then
    raise exception 'feed_client_id_missing' using errcode = 'check_violation';
  end if;
  if p_kind is null or p_kind not in ('text', 'image', 'poll', 'book') then
    raise exception 'feed_kind_invalid' using errcode = 'check_violation';
  end if;
  if p_visibility is null or p_visibility not in ('all', 'friends') then
    raise exception 'feed_visibility_invalid' using errcode = 'check_violation';
  end if;
  if p_kind = 'poll' then
    v_body := null;
  end if;
  if p_kind = 'text' and v_body is null then
    raise exception 'feed_body_empty' using errcode = 'check_violation';
  end if;
  if char_length(v_body) > 2000 then
    raise exception 'feed_body_too_long' using errcode = 'check_violation';
  end if;
  if jsonb_typeof(v_images) <> 'array' then
    raise exception 'feed_images_invalid' using errcode = 'check_violation';
  end if;
  v_count := jsonb_array_length(v_images);
  if (p_kind <> 'image' and v_count <> 0) or (p_kind = 'image' and v_count not between 1 and 4) then
    raise exception 'feed_images_invalid' using errcode = 'check_violation';
  end if;

  -- A poll: a question, 2–6 options (free text, or a book: title, author, cover path), single or multi select and an
  -- optional end time (5 minutes to 30 days from now). Any other kind carries none.
  if p_kind <> 'poll' and p_poll is not null and jsonb_typeof(p_poll) <> 'null' then
    raise exception 'feed_poll_invalid' using errcode = 'check_violation';
  end if;
  if p_kind = 'poll' then
    if p_poll is null or jsonb_typeof(p_poll) <> 'object' then
      raise exception 'feed_poll_invalid' using errcode = 'check_violation';
    end if;
    v_question := btrim(coalesce(p_poll ->> 'question', ''), E' \t\n\r');
    if char_length(v_question) not between 1 and 300 then
      raise exception 'feed_poll_question_invalid' using errcode = 'check_violation';
    end if;
    if coalesce(p_poll ->> 'multi', 'false') not in ('true', 'false') then
      raise exception 'feed_poll_invalid' using errcode = 'check_violation';
    end if;
    v_multi := coalesce(p_poll ->> 'multi', 'false')::boolean;
    begin
      v_ends := (p_poll ->> 'ends_at')::timestamptz;
    exception when others then
      raise exception 'feed_poll_end_invalid' using errcode = 'check_violation';
    end;
    if v_ends is not null and (v_ends < now() + interval '5 minutes' or v_ends > now() + interval '30 days') then
      raise exception 'feed_poll_end_invalid' using errcode = 'check_violation';
    end if;
    v_opts := p_poll -> 'options';
    if v_opts is null or jsonb_typeof(v_opts) <> 'array' or jsonb_array_length(v_opts) not between 2 and 6 then
      raise exception 'feed_poll_options_invalid' using errcode = 'check_violation';
    end if;
    for v_i in 0 .. jsonb_array_length(v_opts) - 1 loop
      v_opt := v_opts -> v_i;
      if jsonb_typeof(v_opt) <> 'object' then
        raise exception 'feed_poll_options_invalid' using errcode = 'check_violation';
      end if;
      v_label := nullif(btrim(coalesce(v_opt ->> 'label', ''), E' \t\n\r'), '');
      v_title := nullif(btrim(coalesce(v_opt ->> 'title', ''), E' \t\n\r'), '');
      v_oauthor := nullif(btrim(coalesce(v_opt ->> 'author', ''), E' \t\n\r'), '');
      v_cover := nullif(v_opt ->> 'cover', '');
      if (v_label is null) = (v_title is null)
         or char_length(v_label) > 120 or char_length(v_title) > 200 or char_length(v_oauthor) > 200
         or (v_cover is not null and (v_title is null or v_cover !~ '^books/[0-9a-f]{32}\.(jpg|png|webp)$')) then
        raise exception 'feed_poll_options_invalid' using errcode = 'check_violation';
      end if;
      v_key := lower(coalesce(v_label, v_title || '|' || coalesce(v_oauthor, '')));
      if v_key = any (v_keys) then
        raise exception 'feed_poll_options_invalid' using errcode = 'check_violation';
      end if;
      v_keys := v_keys || v_key;
    end loop;
  end if;

  -- A book post (the plan's `book`): one book from the search (title, author, our copy of the cover, ISBN, Klappentext)
  -- and a status with only its own fields: reading (page, of how many), finished (stars 1–5, a one-line verdict),
  -- next (nothing more), buddy (the day it starts, optional) or quote (the passage 1–400 and its page). The words in
  -- p_body are optional. Any other kind carries none.
  if p_kind <> 'book' and p_book is not null and jsonb_typeof(p_book) <> 'null' then
    raise exception 'feed_book_invalid' using errcode = 'check_violation';
  end if;
  if p_kind = 'book' then
    v_book := p_book;
    if v_book is null or jsonb_typeof(v_book) <> 'object' then
      raise exception 'feed_book_invalid' using errcode = 'check_violation';
    end if;
    v_status := v_book ->> 'status';
    v_btitle := nullif(btrim(coalesce(v_book ->> 'title', ''), E' \t\n\r'), '');
    v_bauthor := nullif(btrim(coalesce(v_book ->> 'author', ''), E' \t\n\r'), '');
    v_bcover := nullif(v_book ->> 'cover', '');
    v_bisbn := nullif(regexp_replace(coalesce(v_book ->> 'isbn', ''), '[^0-9Xx]', '', 'g'), '');
    v_bblurb := nullif(btrim(coalesce(v_book ->> 'blurb', ''), E' \t\n\r'), '');
    if v_status is null or v_status not in ('reading', 'finished', 'next', 'buddy', 'quote')
       or v_btitle is null or char_length(v_btitle) > 200 or char_length(v_bauthor) > 200
       or (v_bcover is not null and v_bcover !~ '^books/[0-9a-f]{32}\.(jpg|png|webp)$')
       or (v_bisbn is not null and v_bisbn !~ '^([0-9]{13}|[0-9]{9}[0-9Xx])$')
       or char_length(v_bblurb) > 2000 then
      raise exception 'feed_book_invalid' using errcode = 'check_violation';
    end if;
    if (v_book ->> 'progress_page') is not null and (v_book ->> 'progress_page') !~ '^[0-9]{1,5}$'
       or (v_book ->> 'page_count') is not null and (v_book ->> 'page_count') !~ '^[0-9]{1,5}$'
       or (v_book ->> 'quote_page') is not null and (v_book ->> 'quote_page') !~ '^[0-9]{1,5}$'
       or (v_book ->> 'rating') is not null and (v_book ->> 'rating') !~ '^[0-9]$' then
      raise exception 'feed_book_invalid' using errcode = 'check_violation';
    end if;
    v_ppage := (v_book ->> 'progress_page')::integer;
    v_pcount := (v_book ->> 'page_count')::integer;
    v_qpage := (v_book ->> 'quote_page')::integer;
    v_rating := (v_book ->> 'rating')::integer;
    v_verdict := nullif(btrim(coalesce(v_book ->> 'verdict', ''), E' \t\n\r'), '');
    v_quote := nullif(btrim(coalesce(v_book ->> 'quote', ''), E' \t\n\r'), '');
    if (v_ppage is not null and (v_status <> 'reading' or v_ppage not between 1 and 10000))
       or (v_pcount is not null and (v_status <> 'reading' or v_pcount not between 1 and 10000))
       or (v_ppage is not null and v_pcount is not null and v_ppage > v_pcount)
       or (v_pcount is not null and v_ppage is null) then
      raise exception 'feed_book_progress_invalid' using errcode = 'check_violation';
    end if;
    if (v_rating is not null and (v_status <> 'finished' or v_rating not between 1 and 5))
       or (v_verdict is not null and (v_status <> 'finished' or char_length(v_verdict) > 140)) then
      raise exception 'feed_book_rating_invalid' using errcode = 'check_violation';
    end if;
    if (v_book ->> 'starts_on') is not null then
      begin
        v_starts := (v_book ->> 'starts_on')::date;
      exception when others then
        raise exception 'feed_book_date_invalid' using errcode = 'check_violation';
      end;
      if v_status <> 'buddy' or v_starts < current_date - 1 or v_starts > current_date + 365 then
        raise exception 'feed_book_date_invalid' using errcode = 'check_violation';
      end if;
    end if;
    if v_status = 'quote' then
      if v_quote is null or char_length(v_quote) > 400 or (v_qpage is not null and v_qpage not between 1 and 10000) then
        raise exception 'feed_book_quote_invalid' using errcode = 'check_violation';
      end if;
    elsif v_quote is not null or v_qpage is not null then
      raise exception 'feed_book_quote_invalid' using errcode = 'check_violation';
    end if;
  end if;

  -- One post at a time per member: a retry finds the first and the limit cannot be raced past.
  perform pg_advisory_xact_lock(hashtextextended('feed_post:' || v_uid::text, 0));
  select p.id into v_id from public.feed_posts p where p.author_id = v_uid and p.client_id = p_client_id;
  if v_id is not null then
    return v_id;
  end if;
  if (select count(*) from public.feed_posts p
       where p.author_id = v_uid and p.created_at > now() - interval '24 hours') >= 20 then
    raise exception 'feed_rate_limited' using errcode = 'check_violation';
  end if;

  -- Each photo: a well-formed entry, a name the bucket's rules make in her own folder, an object that is there with
  -- a type that fits, and no other post using it.
  for v_i in 0 .. v_count - 1 loop
    v_item := v_images -> v_i;
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'feed_image_invalid' using errcode = 'check_violation';
    end if;
    v_w := case when v_item ->> 'width' ~ '^[0-9]{1,5}$' then (v_item ->> 'width')::integer end;
    v_h := case when v_item ->> 'height' ~ '^[0-9]{1,5}$' then (v_item ->> 'height')::integer end;
    if v_w is null or v_h is null or v_w not between 1 and 10000 or v_h not between 1 and 10000
       or coalesce(v_item ->> 'kind', '') not in ('image', 'gif') then
      raise exception 'feed_image_invalid' using errcode = 'check_violation';
    end if;
    v_path := v_item ->> 'path';
    v_kind := v_item ->> 'kind';
    if v_path is null
       or v_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|webp|gif)$'
       or split_part(v_path, '/', 1) <> v_uid::text
       or exists (select 1 from public.feed_post_images i where i.path = v_path)
       or (select count(*) from jsonb_array_elements(v_images) e where e ->> 'path' = v_path) > 1 then
      raise exception 'feed_image_invalid' using errcode = 'check_violation';
    end if;
    select o.metadata ->> 'mimetype' into v_mime
      from storage.objects o
     where o.bucket_id = 'feed-media' and o.name = v_path;
    if not found then
      raise exception 'feed_image_missing' using errcode = 'check_violation';
    end if;
    if (v_kind = 'gif' and v_mime is distinct from 'image/gif')
       or (v_kind = 'image' and v_mime not in ('image/jpeg', 'image/webp')) then
      raise exception 'feed_image_invalid' using errcode = 'check_violation';
    end if;
  end loop;

  insert into public.feed_posts (author_id, kind, visibility, body, client_id)
  values (v_uid, p_kind, p_visibility, v_body, p_client_id)
  returning id into v_id;

  for v_i in 0 .. v_count - 1 loop
    v_item := v_images -> v_i;
    insert into public.feed_post_images (post_id, position, path, width, height, media_kind)
    values (v_id, v_i, v_item ->> 'path', (v_item ->> 'width')::integer, (v_item ->> 'height')::integer,
            v_item ->> 'kind');
  end loop;

  if p_kind = 'poll' then
    insert into public.feed_polls (post_id, question, multi, ends_at) values (v_id, v_question, v_multi, v_ends);
    for v_i in 0 .. jsonb_array_length(v_opts) - 1 loop
      v_opt := v_opts -> v_i;
      v_title := nullif(btrim(coalesce(v_opt ->> 'title', ''), E' \t\n\r'), '');
      insert into public.feed_poll_options (post_id, position, label, book_title, book_author, book_cover)
      values (v_id, v_i,
              case when v_title is null then nullif(btrim(v_opt ->> 'label', E' \t\n\r'), '') end,
              v_title,
              case when v_title is not null then nullif(btrim(coalesce(v_opt ->> 'author', ''), E' \t\n\r'), '') end,
              case when v_title is not null then nullif(v_opt ->> 'cover', '') end);
    end loop;
  end if;
  if p_kind = 'book' then
    insert into public.feed_book_posts (post_id, status, book_title, book_author, book_cover, book_isbn, book_blurb,
                                        progress_page, page_count, rating, verdict, starts_on, quote, quote_page)
    values (v_id, v_status, v_btitle, v_bauthor, v_bcover, v_bisbn, v_bblurb, v_ppage, v_pcount, v_rating, v_verdict,
            v_starts, v_quote, v_qpage);
  end if;
  return v_id;
end;
$function$
;
