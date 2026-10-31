CREATE OR REPLACE FUNCTION public.forbid_role_self_escalation()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  claims jsonb := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
  -- coalesce: claims without a role key would otherwise make this NULL, and
  -- `not NULL` would skip the check below.
  trusted boolean := claims is null or coalesce(claims ->> 'role' = 'service_role', false);
begin
  if new.role is distinct from old.role
     and not trusted
     and not public.is_admin() then
    raise exception 'role_change_forbidden' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$function$
;
