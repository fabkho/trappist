CREATE OR REPLACE FUNCTION public.chat_media_writable(p_name text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select auth.uid() is not null
     and p_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|webp|gif|m4a|webm|ogg)$'
     and split_part(p_name, '/', 2) = auth.uid()::text
     and public.conversation_writable(public.chat_media_conversation(p_name));
$function$
;
