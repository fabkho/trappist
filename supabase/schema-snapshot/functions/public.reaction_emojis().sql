CREATE OR REPLACE FUNCTION public.reaction_emojis()
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select array['❤️', '😂', '😮', '😢', '🔥', '📚']::text[];
$function$
;
