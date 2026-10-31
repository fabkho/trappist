CREATE OR REPLACE FUNCTION public.books_allowed()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select auth.uid() is not null
     and exists (select 1 from public.profiles where id = auth.uid())
     and not public.is_banned(auth.uid());
$function$
;
