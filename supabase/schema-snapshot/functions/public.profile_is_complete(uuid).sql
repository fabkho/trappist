CREATE OR REPLACE FUNCTION public.profile_is_complete(p_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select exists (select 1 from public.profiles where id = p_id and completed_at is not null);
$function$
;
