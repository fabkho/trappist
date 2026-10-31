CREATE OR REPLACE FUNCTION public.group_photo_conversation(p_name text)
 RETURNS uuid
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select case when p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/photo-[0-9]+(-256)?\.jpg$'
              then split_part(p_name, '/', 1)::uuid end;
$function$
;
