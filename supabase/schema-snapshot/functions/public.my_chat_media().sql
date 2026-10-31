CREATE OR REPLACE FUNCTION public.my_chat_media()
 RETURNS SETOF text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select o.name from storage.objects o
   where o.bucket_id = 'chat-media'
     and auth.uid() is not null
     and split_part(o.name, '/', 2) = auth.uid()::text
   order by o.name;
$function$
;
