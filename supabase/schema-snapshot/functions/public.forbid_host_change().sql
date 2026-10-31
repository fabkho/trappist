CREATE OR REPLACE FUNCTION public.forbid_host_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  claims jsonb := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
  trusted boolean := claims is null or coalesce(claims ->> 'role' = 'service_role', false);
begin
  if new.is_host is distinct from old.is_host and not trusted then
    raise exception 'host_change_forbidden' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$function$
;
