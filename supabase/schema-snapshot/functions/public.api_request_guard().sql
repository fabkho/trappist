CREATE OR REPLACE FUNCTION public.api_request_guard()
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
begin
  if auth.uid() is not null and public.is_banned(auth.uid()) then
    raise exception 'account_banned' using errcode = 'insufficient_privilege';
  end if;
end;
$function$
;
