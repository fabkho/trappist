CREATE OR REPLACE FUNCTION public.profile_hidden(p_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select exists (select 1 from public.accounts a where a.id = p_id and a.hidden);
$function$
;
