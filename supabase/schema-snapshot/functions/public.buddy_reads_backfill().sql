CREATE OR REPLACE FUNCTION public.buddy_reads_backfill()
 RETURNS integer
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  with made as (
    insert into public.buddy_reads (conversation_id, source_post_id, book_title, book_author, book_cover, book_isbn,
                                    created_by, created_at)
    select g.conversation_id, g.source_post_id, g.book ->> 'title', g.book ->> 'author', g.book ->> 'cover', g.book ->> 'isbn',
           g.created_by, g.created_at
      from public.chat_groups g
     where g.book is not null
       and not exists (select 1 from public.buddy_reads b where b.conversation_id = g.conversation_id)
    on conflict (source_post_id) do nothing
    returning 1)
  select count(*)::integer from made;
$function$
;
