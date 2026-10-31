CREATE OR REPLACE FUNCTION public.feed_media_writable(p_name text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select auth.uid() is not null
     and p_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|webp|gif)$'
     and split_part(p_name, '/', 1) = auth.uid()::text
     and public.member_visible(auth.uid())
     and not public.profile_hidden(auth.uid());
$function$
;
