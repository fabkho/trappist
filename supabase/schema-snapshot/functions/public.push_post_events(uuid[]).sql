CREATE OR REPLACE FUNCTION public.push_post_events(p_ids uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
declare
  v_url text;
  v_secret text;
  v_from integer;
begin
  if p_ids is null or cardinality(p_ids) = 0 then
    return;
  end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'push_function_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'push_webhook_secret';
  if coalesce(v_url, '') = '' or coalesce(v_secret, '') = '' then
    return;
  end if;
  for v_from in select generate_series(1, cardinality(p_ids), 100) loop
    perform net.http_post(
      url := v_url,
      body := jsonb_build_object('event_ids', to_jsonb(p_ids[v_from:v_from + 99])),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', v_secret),
      timeout_milliseconds := 20000);
  end loop;
end;
$function$
;
