CREATE OR REPLACE FUNCTION public.member_visible(p_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select public.visible_between(auth.uid(), p_id)
     and (p_id = auth.uid() or not public.profile_hidden(p_id));
$function$
;
