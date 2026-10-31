CREATE OR REPLACE FUNCTION public.is_banned(p_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select exists (select 1 from public.accounts where id = p_id and banned_at is not null);
$function$
;
