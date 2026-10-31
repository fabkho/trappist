CREATE OR REPLACE FUNCTION public.chat_media_sweep_done(p_paths text[])
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  delete from public.chat_media_trash where path = any(coalesce(p_paths, '{}'));
$function$
;
