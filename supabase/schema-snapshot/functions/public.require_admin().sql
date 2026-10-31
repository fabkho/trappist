CREATE OR REPLACE FUNCTION public.require_admin()
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'admin_only' using errcode = 'insufficient_privilege';
  end if;
  return auth.uid();
end;
$function$
;
