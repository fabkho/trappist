CREATE OR REPLACE FUNCTION public.book_chat_lock(p_post uuid)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select pg_advisory_xact_lock(hashtextextended('book_chat:' || p_post::text, 0));
$function$
;
