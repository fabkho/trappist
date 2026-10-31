CREATE OR REPLACE FUNCTION public.group_photo_readable(p_name text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select auth.uid() is not null
     and public.group_photo_conversation(p_name) is not null
     and public.group_member_active(public.group_photo_conversation(p_name), auth.uid());
$function$
;
