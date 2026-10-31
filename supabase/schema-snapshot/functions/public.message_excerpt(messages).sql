CREATE OR REPLACE FUNCTION public.message_excerpt(m messages)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select left(case m.kind
           when 'media' then concat_ws(E'\n',
             case m.media_kind when 'image' then 'Foto' when 'gif' then 'GIF' when 'voice' then 'Sprachnachricht' end,
             nullif(m.body, ''))
           when 'book' then concat_ws(E'\n',
             (m.book ->> 'title') || coalesce(' – ' || (m.book ->> 'author'), '') || ' (' || (m.book ->> 'status') || ')',
             case when m.book ->> 'quote' is not null
                  then '„' || (m.book ->> 'quote') || '“' || coalesce(', S. ' || (m.book ->> 'quote_page'), '') end,
             case when m.book ->> 'rating' is not null or m.book ->> 'verdict' is not null
                  then concat_ws(' ', repeat('★', coalesce((m.book ->> 'rating')::int, 0)), m.book ->> 'verdict') end,
             nullif(m.body, ''))
           else m.body
         end, 2000);
$function$
;
