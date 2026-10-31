CREATE OR REPLACE FUNCTION public.chat_media_sweep_kick()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_url text;
  v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'chat_media_sweep_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'chat_media_sweep_secret';
  if coalesce(v_url, '') = '' or coalesce(v_secret, '') = '' then
    return;
  end if;
  perform net.http_post(
    url := v_url,
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sweep-secret', v_secret),
    timeout_milliseconds := 20000);
exception when others then
  raise warning 'chat-media sweep not requested: %', sqlerrm;
end;
$function$
;
