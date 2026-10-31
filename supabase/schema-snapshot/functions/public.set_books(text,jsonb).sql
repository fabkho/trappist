CREATE OR REPLACE FUNCTION public.set_books(p_kind text, p_items jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_known jsonb;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if p_kind is null or p_kind not in ('top', 'hate', 'sub') then
    raise exception 'books_kind_unknown' using errcode = 'check_violation';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'books_items_invalid' using errcode = 'check_violation';
  end if;
  if jsonb_array_length(p_items) > 10 then
    raise exception 'books_too_many' using errcode = 'check_violation';
  end if;

  -- The covers she has, before the list is replaced.
  select coalesce(jsonb_agg(jsonb_build_object('title', b.title, 'author', b.author, 'cover', b.cover, 'isbn', b.isbn, 'blurb', b.blurb)), '[]'::jsonb)
    into v_known
    from public.books b
   where b.profile_id = v_uid and (b.cover is not null or b.isbn is not null or b.blurb is not null);

  delete from public.books where profile_id = v_uid and kind = p_kind;

  insert into public.books (profile_id, kind, position, title, author, cover, isbn, blurb)
  select v_uid, p_kind, t.ord::smallint,
         coalesce(t.item ->> 'title', ''), t.item ->> 'author',
         coalesce(
           nullif(t.item ->> 'cover', ''),
           (select k.cover
              from jsonb_to_recordset(v_known) as k(title text, author text, cover text)
             where k.title = btrim(coalesce(t.item ->> 'title', ''))
               and k.author is not distinct from nullif(btrim(t.item ->> 'author'), '')
               and k.cover is not null
             limit 1)),
         coalesce(
           nullif(regexp_replace(coalesce(t.item ->> 'isbn', ''), '[^0-9Xx]', '', 'g'), ''),
           (select k.isbn
              from jsonb_to_recordset(v_known) as k(title text, author text, isbn text)
             where k.title = btrim(coalesce(t.item ->> 'title', ''))
               and k.author is not distinct from nullif(btrim(t.item ->> 'author'), '')
               and k.isbn is not null
             limit 1)),
         coalesce(
           nullif(btrim(t.item ->> 'blurb'), ''),
           (select k.blurb
              from jsonb_to_recordset(v_known) as k(title text, author text, blurb text)
             where k.title = btrim(coalesce(t.item ->> 'title', ''))
               and k.author is not distinct from nullif(btrim(t.item ->> 'author'), '')
               and k.blurb is not null
             limit 1))
  from jsonb_array_elements(p_items) with ordinality as t(item, ord);
end;
$function$
;
