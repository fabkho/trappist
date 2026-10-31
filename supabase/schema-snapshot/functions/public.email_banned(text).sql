CREATE OR REPLACE FUNCTION public.email_banned(p_email text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select p_email is not null and exists (select 1 from public.banned_emails where email = p_email::citext);
$function$
;
