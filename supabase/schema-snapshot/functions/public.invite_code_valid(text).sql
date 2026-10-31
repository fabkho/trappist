CREATE OR REPLACE FUNCTION public.invite_code_valid(p_code text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select exists (
    select 1 from public.invite_codes c
    where c.code = p_code::citext
      and c.revoked_at is null
      and c.uses < c.max_uses
      and (c.expires_at is null or c.expires_at > now())
  );
$function$
;
