-- TMDB's six months, by itself: a monthly job asks the Edge Function `screens` to refresh the TMDB entries
-- last looked at 150 days ago (README "Production: refreshing TMDB data"; the function's side and the
-- service-role functions are in 20270312130000_screens_tmdb_refresh.sql).
--
-- TMDB allows no cached data older than six months. The job runs on the 3rd of every month at 04:17 UTC, so an
-- entry is at most 150 + 31 days old when it is next looked at: inside six months. An entry TMDB failed on is
-- asked again the next month (the operator's `supabase/scripts/backfill-screens.sh refresh` is there for a
-- run that needs more).
--
-- The job is the same shape as the chat-media sweep (20270303120000_chat_media_sweep.sql): pg_net posts to the
-- function with the shared secret in `x-refresh-secret`, both URL and secret from Vault (`screens_refresh_url`,
-- `screens_refresh_secret`); nothing is sent while Vault lacks them, locally for instance. No JWT is involved:
-- the function checks the secret (verify_jwt is off for `screens` in supabase/config.toml).

-- Asks the Edge Function to refresh now. Both Vault values, or nothing is sent; a failure here never blocks
-- the caller. One call takes at most 100 entries (the function's limit): with about 50 members the entries due
-- in a month fit; the answer's `remaining` (in net._http_response) says when they did not.
create or replace function public.screens_refresh_kick()
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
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
$$;

comment on function public.screens_refresh_kick() is
  'Asks the Edge Function screens to refresh the TMDB entries older than 150 days (pg_net, with the Vault values '
  'screens_refresh_url and screens_refresh_secret; without them it does nothing). Called by the monthly pg_cron job '
  'refresh-screens-tmdb.';

revoke all on function public.screens_refresh_kick() from public, anon, authenticated;

-- Scheduling by name is an upsert, so re-running this migration is harmless.
select cron.schedule('refresh-screens-tmdb', '17 4 3 * *', $$ select public.screens_refresh_kick() $$);
