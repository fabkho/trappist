CREATE OR REPLACE FUNCTION public.my_role()
 RETURNS TABLE(is_admin boolean, is_host boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  return query
    select public.is_admin(),
           coalesce((select a.is_host from public.accounts a where a.id = auth.uid() and a.banned_at is null), false);
end;
$function$
;
