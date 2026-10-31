CREATE OR REPLACE FUNCTION public.is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select exists (
    select 1 from public.accounts a
    where a.id = auth.uid() and a.role = 'admin' and a.banned_at is null
  );
$function$
;
