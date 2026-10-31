CREATE OR REPLACE FUNCTION public.set_recommended_book(p_item jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid    uuid := auth.uid();
  v_title  text;
  v_author text;
  v_cover  text;
  v_isbn   text;
  v_blurb  text;
  v_note   text;
begin
  if v_uid is null or not exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  -- null (or JSON null) clears the recommendation.
  if p_item is null or jsonb_typeof(p_item) = 'null' then
    delete from public.recommended_books where profile_id = v_uid;
    return;
  end if;
  if jsonb_typeof(p_item) <> 'object' then
    raise exception 'recommend_item_invalid' using errcode = 'check_violation';
  end if;

  v_title := btrim(coalesce(p_item ->> 'title', ''));
  -- A blank title is the empty form: nothing to keep.
  if v_title = '' then
    delete from public.recommended_books where profile_id = v_uid;
    return;
  end if;
  v_author := nullif(btrim(coalesce(p_item ->> 'author', '')), '');
  v_cover  := nullif(p_item ->> 'cover', '');
  v_isbn   := nullif(regexp_replace(coalesce(p_item ->> 'isbn', ''), '[^0-9Xx]', '', 'g'), '');
  v_blurb  := nullif(btrim(coalesce(p_item ->> 'blurb', '')), '');
  v_note   := nullif(btrim(coalesce(p_item ->> 'note', '')), '');

  -- The same book again, without what the search gave it: what she already has for that title and author
  -- (this recommendation first, then her books) stays.
  if v_cover is null or v_isbn is null or v_blurb is null then
    select coalesce(v_cover, (array_agg(k.cover order by k.rank) filter (where k.cover is not null))[1]),
           coalesce(v_isbn, (array_agg(k.isbn order by k.rank) filter (where k.isbn is not null))[1]),
           coalesce(v_blurb, (array_agg(k.blurb order by k.rank) filter (where k.blurb is not null))[1])
      into v_cover, v_isbn, v_blurb
      from (select r.title, r.author, r.cover, r.isbn, r.blurb, 0 as rank
              from public.recommended_books r where r.profile_id = v_uid
            union all
            select b.title, b.author, b.cover, b.isbn, b.blurb, 1
              from public.books b where b.profile_id = v_uid) k
     where k.title = v_title and k.author is not distinct from v_author;
  end if;

  insert into public.recommended_books (profile_id, title, author, cover, isbn, blurb, note)
  values (v_uid, v_title, v_author, v_cover, v_isbn, v_blurb, v_note)
  on conflict (profile_id) do update
     set title = excluded.title, author = excluded.author, cover = excluded.cover,
         isbn = excluded.isbn, blurb = excluded.blurb, note = excluded.note;
end;
$function$
;
