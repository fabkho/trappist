CREATE OR REPLACE FUNCTION public.screens_refresh_kick()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_url text;
  v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'screens_refresh_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'screens_refresh_secret';
  if coalesce(v_url, '') = '' or coalesce(v_secret, '') = '' then
    return;
  end if;
  perform net.http_post(
    url := v_url,
    body := '{"refresh":{"limit":100}}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-refresh-secret', v_secret),
    timeout_milliseconds := 150000);
exception when others then
  raise warning 'screens refresh not requested: %', sqlerrm;
end;
$function$
;
