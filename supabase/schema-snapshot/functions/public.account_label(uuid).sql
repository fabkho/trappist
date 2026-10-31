CREATE OR REPLACE FUNCTION public.account_label(p_id uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select coalesce((select p.name from public.profiles p where p.id = p_id),
                  (select u.email::text from auth.users u where u.id = p_id));
$function$
;
