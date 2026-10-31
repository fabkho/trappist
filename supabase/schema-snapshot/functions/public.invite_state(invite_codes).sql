CREATE OR REPLACE FUNCTION public.invite_state(c invite_codes)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_catalog'
AS $function$
  select case when c.revoked_at is not null then 'revoked'
              when c.uses >= c.max_uses then 'used_up'
              when c.expires_at is not null and c.expires_at <= now() then 'expired'
              else 'active' end;
$function$
;
