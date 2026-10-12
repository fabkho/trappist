-- The monthly TMDB refresh (20270313120000_screens_refresh_cron.sql):
--   supabase test db
--
-- pg_cron runs screens_refresh_kick() on the 3rd of every month at 04:17 UTC. The kick asks the Edge Function
-- `screens` (pg_net) with the shared secret in `x-refresh-secret`, both from Vault; without the Vault rows it
-- sends nothing. Members cannot call it.

begin;
select plan(13);

-- ------------------------------------------------------------ the schedule

select is((select schedule from cron.job where jobname = 'refresh-screens-tmdb'), '17 4 3 * *',
  'monthly: the 3rd at 04:17 UTC, by pg_cron');
select ok((select command from cron.job where jobname = 'refresh-screens-tmdb') like '%screens_refresh_kick()%',
  'the job calls the kick');
select is((select count(*)::int from cron.job where jobname = 'refresh-screens-tmdb'), 1, 'and there is one such job');

-- ------------------------------------------------------ without the Vault rows

delete from vault.secrets where name in ('screens_refresh_url', 'screens_refresh_secret');
select lives_ok($$ select public.screens_refresh_kick() $$, 'the kick runs without Vault rows and does not fail');
select is((select count(*)::int from net.http_request_queue q where q.url like 'http://refresh.example.test/%'), 0,
  'and asks nobody');

select vault.create_secret('http://refresh.example.test/functions/v1/screens', 'screens_refresh_url');
select public.screens_refresh_kick();
select is((select count(*)::int from net.http_request_queue q where q.url like 'http://refresh.example.test/%'), 0,
  'the address alone is no reason to ask: the secret is missing too');

-- ------------------------------------------------------------- with both

select vault.create_secret('test-refresh-secret', 'screens_refresh_secret');
select public.screens_refresh_kick();
select is(
  (select count(*)::int from net.http_request_queue q where q.url = 'http://refresh.example.test/functions/v1/screens'),
  1, 'with both, the function is asked once');
select is(
  (select row(q.method, q.headers ->> 'x-refresh-secret')::text from net.http_request_queue q
    where q.url = 'http://refresh.example.test/functions/v1/screens'),
  row('POST', 'test-refresh-secret')::text, 'as a POST, with the shared secret in x-refresh-secret');
select is(
  (select (convert_from(q.body, 'utf8')::jsonb -> 'refresh' ->> 'limit') from net.http_request_queue q
    where q.url = 'http://refresh.example.test/functions/v1/screens'),
  '100', 'for at most 100 entries');
select ok(
  (select not (convert_from(q.body, 'utf8')::jsonb ? 'backfill') from net.http_request_queue q
    where q.url = 'http://refresh.example.test/functions/v1/screens'),
  'and never a backfill');

-- ------------------------------------------------------- only the server

set local role authenticated;
select throws_ok($$ select public.screens_refresh_kick() $$, '42501', null, 'a member cannot ask for the refresh');
reset role;
set local role anon;
select throws_ok($$ select public.screens_refresh_kick() $$, '42501', null, 'nor anon');
reset role;
select is((select has_function_privilege('authenticated', 'public.screens_refresh_kick()', 'execute')), false,
  'authenticated has no execute right on it');

select * from finish();
rollback;
