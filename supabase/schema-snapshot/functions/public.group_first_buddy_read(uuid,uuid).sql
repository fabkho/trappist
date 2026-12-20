CREATE OR REPLACE FUNCTION public.group_first_buddy_read(p_conversation uuid, p_post uuid)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  insert into public.buddy_reads (conversation_id, source_post_id, book_title, book_author, book_cover, book_isbn, created_by)
  select p_conversation, b.post_id, b.book_title, b.book_author, b.book_cover, b.book_isbn, g.created_by
    from public.feed_book_posts b
    join public.chat_groups g on g.conversation_id = p_conversation
   where b.post_id = p_post
     and g.visibility <> 'public'
  on conflict (source_post_id) do nothing;
$function$
;
