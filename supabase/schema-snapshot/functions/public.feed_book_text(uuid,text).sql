CREATE OR REPLACE FUNCTION public.feed_book_text(p_post uuid, p_body text)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select concat_ws(E'\n',
           b.book_title || coalesce(' – ' || b.book_author, '') || ' (' || b.status || ')',
           case when b.quote is not null then '„' || b.quote || '“' || coalesce(', S. ' || b.quote_page, '') end,
           case when b.rating is not null or b.verdict is not null
                then concat_ws(' ', repeat('★', coalesce(b.rating, 0)), b.verdict) end,
           p_body)
    from public.feed_book_posts b where b.post_id = p_post;
$function$
;
