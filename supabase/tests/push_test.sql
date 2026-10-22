-- Web Push (#18):
--   supabase test db
--
-- As real members: a device is saved and forgotten only through
-- save_/delete_push_subscription(), her own only; a banned member is refused.
-- The rules of who hears of what are the triggers' (push_events): a message →
-- the other member, a request → the member asked, an accept → the member who
-- asked; never for a decline or a withdrawal, never across a block or a ban,
-- never without a device, never with her switch off. A failing push never
-- stops the write. Each event is handed to the function only when Vault holds
-- its address and secret; the function's two calls are the service role's.
-- Counts are of named rows only.

begin;
select plan(60);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('PUSHTEST', 'push tests', 50);

create or replace function tests.signup(p_email text, p_meta jsonb)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          p_email, '{"terms_accepted":true}'::jsonb || p_meta, now(), now(), now());
  return v_id;
end;
$$;

create or replace function tests.act_as(p_id uuid)
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
  set local role authenticated;
end;
$$;

create or replace function tests.as_server()
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  reset role;
end;
$$;

insert into public.weekends (id, title, starts_on, ends_on, location)
  values ('9054a9e5-0000-4000-8000-000000000001', 'Pushwochenende', '2026-05-01', '2026-05-03', 'Harz');

create or replace function tests.member(p_name text)
returns uuid language plpgsql as $$
declare v_id uuid;
begin
  v_id := tests.signup(lower(p_name) || '-' || gen_random_uuid() || '@example.com',
                       jsonb_build_object('name', p_name, 'invite_code', 'PUSHTEST'));
  update public.profiles
     set birth_date = '1985-06-15', city = 'Leipzig', lat = 51.3397, lng = 12.3731, genres = array['lyrik']
   where id = v_id;
  insert into public.profile_weekends (profile_id, weekend_id)
    values (v_id, '9054a9e5-0000-4000-8000-000000000001');
  insert into public.books (profile_id, kind, position, title) values (v_id, 'top', 1, 'Emma');
  update public.profiles set completed_at = now() where id = v_id;
  return v_id;
end;
$$;

-- A device of hers: a made-up endpoint and keys of the right shape.
create or replace function tests.device(p_name text)
returns void language sql as $$
  select public.save_push_subscription('https://push.example.test/' || p_name || '-' || gen_random_uuid(),
                                       repeat('B', 87), repeat('a', 22), 'Testbrowser ' || p_name);
$$;

-- Events for a member of a kind, from an actor (any when null).
create or replace function tests.events(p_recipient uuid, p_kind text, p_actor uuid default null)
returns integer language sql security definer as $$
  select count(*)::int from public.push_events
   where recipient = p_recipient and kind = p_kind and (p_actor is null or actor = p_actor);
$$;

-- The conversation of her newest event of a kind.
create or replace function tests.event_conversation(p_recipient uuid, p_kind text)
returns uuid language sql security definer as $$
  select conversation_id from public.push_events where recipient = p_recipient and kind = p_kind
   order by created_at desc limit 1;
$$;

select tests.member('Ana Lind')  as ana_id \gset
select tests.member('Bea')  as bea_id \gset
select tests.member('Cleo') as cleo_id \gset
select tests.member('Dora') as dora_id \gset
select tests.member('Eva')  as eva_id \gset
select tests.member('Fay')  as fay_id \gset
select tests.member('Gina') as gina_id \gset
grant usage on schema tests to authenticated;
grant execute on all functions in schema tests to authenticated;

-- No function is called while this test runs (it rolls back anyway); the
-- hand-over is tested on its own below.
delete from vault.secrets where name in ('push_function_url', 'push_webhook_secret');

-- ---------------------------------------------------------- privileges

select tests.act_as(:'ana_id');
select throws_ok($$ select * from public.push_subscriptions $$, '42501', null,
  'nobody reads the devices directly');
select throws_ok(format($$ insert into public.push_subscriptions (profile_id, endpoint, p256dh, auth)
                           values (%L, 'https://x.test/1', repeat('B', 87), repeat('a', 22)) $$, :'ana_id'),
  '42501', null, 'nor writes them');
select throws_ok($$ select * from public.push_events $$, '42501', null, 'nor reads the events');
select ok(not has_function_privilege('anon', 'public.save_push_subscription(text, text, text, text)', 'execute'),
  'a visitor saves no device');
select ok(not has_function_privilege('anon', 'public.delete_push_subscription(text)', 'execute'),
  'nor deletes one');
select ok(not has_function_privilege('authenticated', 'public.push_wanted(uuid, uuid, text, uuid, uuid)', 'execute'),
  'a member cannot ask the rules about anybody');
select ok(not has_function_privilege('authenticated', 'public.push_delivery(uuid)', 'execute')
      and not has_function_privilege('authenticated', 'public.push_delivered(uuid, text, uuid[])', 'execute'),
  'nor read or mark an event as the function does');
select ok(has_function_privilege('service_role', 'public.push_delivery(uuid)', 'execute')
      and has_function_privilege('service_role', 'public.push_delivered(uuid, text, uuid[])', 'execute'),
  'the function (service role) can');

-- ------------------------------------------------------------- her devices

select throws_ok($$ select public.save_push_subscription('ftp://x', repeat('B', 87), repeat('a', 22)) $$,
  '23514', 'push_subscription_invalid', 'an address that is no URL is refused');
select throws_ok($$ select public.save_push_subscription('https://push.example.test/x', 'kurz', repeat('a', 22)) $$,
  '23514', 'push_subscription_invalid', 'as are keys of the wrong shape');

select lives_ok($$ select public.save_push_subscription('https://push.example.test/shared-device', repeat('B', 87),
                                                       repeat('a', 22), 'Safari auf dem iPhone') $$,
  'Ana saves this device');
select public.save_push_subscription('https://push.example.test/shared-device', repeat('C', 87), repeat('b', 22),
                                     'Safari auf dem iPhone');
select tests.as_server();
select is((select row(count(*), min(profile_id::text), min(p256dh))::text from public.push_subscriptions
            where endpoint = 'https://push.example.test/shared-device'),
  row(1::bigint, :'ana_id'::text, repeat('C', 87))::text, 'saving again updates the one row (new keys)');

-- Bea signs in on the same device: the address is hers now.
select tests.act_as(:'bea_id');
select public.save_push_subscription('https://push.example.test/shared-device', repeat('C', 87), repeat('b', 22),
                                     'Safari auf dem iPhone');
select tests.as_server();
select is((select profile_id from public.push_subscriptions where endpoint = 'https://push.example.test/shared-device'),
  :'bea_id'::uuid, 'an address another account left on the device moves to the one who saves it');

-- Knowing the address is not enough: with other keys it stays Bea's, silently.
select tests.act_as(:'cleo_id');
select lives_ok($$ select public.save_push_subscription('https://push.example.test/shared-device', repeat('D', 87),
                                                       repeat('d', 22), 'Fremd') $$,
  'saving somebody else''s address with other keys says nothing');
select tests.as_server();
select is((select row(profile_id, p256dh)::text from public.push_subscriptions
            where endpoint = 'https://push.example.test/shared-device'),
  row(:'bea_id'::uuid, repeat('C', 87))::text, 'and takes nothing over');

select tests.act_as(:'ana_id');
select lives_ok($$ select public.delete_push_subscription('https://push.example.test/shared-device') $$,
  'Ana deleting it says nothing');
select tests.as_server();
select is((select count(*)::int from public.push_subscriptions where endpoint = 'https://push.example.test/shared-device'),
  1, 'and changes nothing: it is not hers');
select tests.act_as(:'bea_id');
select public.delete_push_subscription('https://push.example.test/shared-device');
select tests.as_server();
select is((select count(*)::int from public.push_subscriptions where endpoint = 'https://push.example.test/shared-device'),
  0, 'Bea forgets her own');

-- At most ten devices; the longest unused go.
select tests.act_as(:'gina_id');
select tests.device('gina') from generate_series(1, 11);
select tests.as_server();
select is((select count(*)::int from public.push_subscriptions where profile_id = :'gina_id'), 10,
  'ten devices at most');

-- Everyone below but Cleo has a device.
select tests.act_as(:'ana_id');  select tests.device('ana');
select tests.act_as(:'bea_id');  select tests.device('bea');
select tests.act_as(:'dora_id'); select tests.device('dora');
select tests.act_as(:'eva_id');  select tests.device('eva');
select tests.act_as(:'fay_id');  select tests.device('fay');

-- ------------------------------------------------------------ the rules

-- A request → the member asked.
select tests.act_as(:'bea_id');
select public.request_connection(:'ana_id') as ab_conn \gset
select is(tests.events(:'ana_id', 'request', :'bea_id'), 1, 'a request: Ana, who was asked, hears of it');
select is(tests.events(:'bea_id', 'request'), 0, 'Bea, who asked, does not');

-- Without a device, nothing.
select tests.act_as(:'ana_id');
select public.request_connection(:'cleo_id');
select is(tests.events(:'cleo_id', 'request'), 0, 'no event for a member without a device');

-- An accept → the member who asked, with the conversation.
select public.respond_connection(:'ab_conn', true);
select public.conversation_with(:'bea_id') as ab_conv \gset
select is(tests.events(:'bea_id', 'accept', :'ana_id'), 1, 'an accept: Bea, who asked, hears of it');
select is(tests.event_conversation(:'bea_id', 'accept'),
  :'ab_conv'::uuid, 'with the conversation it opened');
select is(tests.events(:'ana_id', 'accept'), 0, 'Ana, who accepted, does not');
select is(tests.events(:'bea_id', 'message') + tests.events(:'ana_id', 'message'), 0,
  'the "connected" line is no message of its own');

-- A message → the other member, never the sender.
select tests.act_as(:'bea_id');
select public.send_message(:'ab_conv', 'Geheimer Text', gen_random_uuid());
select is(tests.events(:'ana_id', 'message', :'bea_id'), 1, 'a message: the other member hears of it');
select is(tests.events(:'bea_id', 'message'), 0, 'the sender does not');
select is(tests.event_conversation(:'ana_id', 'message'),
  :'ab_conv'::uuid, 'with its conversation');
select public.set_phone('0170 2222222');
select public.share_phone(:'ab_conv', gen_random_uuid());
select is(tests.events(:'ana_id', 'message', :'bea_id'), 2, 'a shared number is a message too');

-- Her switch off: nothing of that kind; the others still come.
select tests.act_as(:'ana_id');
select public.set_notification_prefs(p_messages => false);
select tests.act_as(:'bea_id');
select public.send_message(:'ab_conv', 'Noch eine', gen_random_uuid());
select is(tests.events(:'ana_id', 'message'), 2, 'messages switched off: no event');
select tests.act_as(:'ana_id');
select public.set_notification_prefs(p_messages => true, p_requests => false);
select tests.act_as(:'eva_id');
select public.request_connection(:'ana_id') as ea_conn \gset
select is(tests.events(:'ana_id', 'request', :'eva_id'), 0, 'requests switched off: no event');
select tests.act_as(:'bea_id');
select public.send_message(:'ab_conv', 'Und noch eine', gen_random_uuid());
select is(tests.events(:'ana_id', 'message'), 3, 'messages on again: they come');
select tests.act_as(:'ana_id');
select public.set_notification_prefs(p_requests => true);

-- A decline is never news; a declined request asked again reaches nobody.
select public.respond_connection(:'ea_conn', false);
select is(tests.events(:'eva_id', 'accept') + tests.events(:'eva_id', 'request'), 0,
  'a decline tells Eva nothing');
select tests.act_as(:'eva_id');
select public.withdraw_connection(:'ea_conn');
select public.request_connection(:'ana_id');
select is(tests.events(:'ana_id', 'request', :'eva_id'), 0,
  'her declined request asked again reaches nobody');
-- Ana, who declined, asks Eva herself: a fresh request for Eva.
select tests.act_as(:'ana_id');
select public.request_connection(:'eva_id');
select is(tests.events(:'eva_id', 'request', :'ana_id'), 1, 'the one who declined asking later is a request');

-- A withdrawal is no news either.
select public.request_connection(:'fay_id') as af_conn \gset
select is(tests.events(:'fay_id', 'request', :'ana_id'), 1, 'Fay is asked');
select public.withdraw_connection(:'af_conn');
select is(tests.events(:'fay_id', 'request') + tests.events(:'fay_id', 'accept'), 1,
  'withdrawing it tells her nothing more');

-- Across a block, either way: nothing (written straight into the table, the
-- only way anything reaches a blocked pair).
select tests.act_as(:'bea_id');
select public.block_member(:'ana_id');
select tests.as_server();
insert into public.messages (conversation_id, sender_id, body, kind, client_id)
  values (:'ab_conv', :'bea_id', 'durch die Blockade', 'text', gen_random_uuid());
insert into public.messages (conversation_id, sender_id, body, kind, client_id)
  values (:'ab_conv', :'ana_id', 'zurück', 'text', gen_random_uuid());
select is(tests.events(:'ana_id', 'message') + tests.events(:'bea_id', 'message'), 3,
  'no message event across a block, from either side');
select ok(not public.push_wanted(:'ana_id', :'bea_id', 'message') and not public.push_wanted(:'bea_id', :'ana_id', 'request'),
  'the rule says no both ways');
select tests.act_as(:'bea_id');
select public.unblock_member(:'ana_id');

-- A banned member: nothing to her, nothing from her.
select tests.as_server();
update public.accounts set banned_at = now() where id = :'bea_id';
insert into public.messages (conversation_id, sender_id, body, kind, client_id)
  values (:'ab_conv', :'bea_id', 'gesperrt', 'text', gen_random_uuid());
insert into public.messages (conversation_id, sender_id, body, kind, client_id)
  values (:'ab_conv', :'ana_id', 'an eine Gesperrte', 'text', gen_random_uuid());
select is(tests.events(:'ana_id', 'message') + tests.events(:'bea_id', 'message'), 3,
  'no message event from or to a banned member');

select tests.act_as(:'bea_id');
select throws_ok($$ select tests.device('bea-banned') $$, '42501', 'account_banned', 'she saves no device');
select throws_ok($$ select public.delete_push_subscription('https://push.example.test/x') $$, '42501',
  'account_banned', 'nor deletes one (the request guard refuses her first anyway)');
select tests.as_server();
update public.accounts set banned_at = null where id = :'bea_id';

-- ------------------------------------------------- push never blocks a write

select tests.as_server();
alter table public.push_events add constraint push_events_broken check (false) not valid;
select tests.act_as(:'bea_id');
set local client_min_messages = error;  -- the trigger's warning is expected here
select lives_ok(format($$ select public.send_message(%L, 'Trotzdem gesendet', gen_random_uuid()) $$, :'ab_conv'),
  'a failing push does not stop the message');
select tests.as_server();
select is((select count(*)::int from public.messages where conversation_id = :'ab_conv' and body = 'Trotzdem gesendet'),
  1, 'it is there');
alter table public.push_events drop constraint push_events_broken;
reset client_min_messages;

-- --------------------------------------------------------- the hand-over

select tests.as_server();
select is((select count(*)::int from net.http_request_queue q
            where convert_from(q.body, 'utf8')::jsonb -> 'event_ids' ?| (select array_agg(id::text) from public.push_events)),
  0, 'without the function''s address and secret in Vault, nothing is posted');

-- Within one transaction every event has the same created_at: the earlier ones go, so the next is the one.
delete from public.push_events where recipient = :'ana_id' and kind = 'message';
select vault.create_secret('http://function.example.test/functions/v1/push', 'push_function_url');
select vault.create_secret('test-webhook-secret', 'push_webhook_secret');
select tests.act_as(:'bea_id');
select public.send_message(:'ab_conv', 'Mit Vault', gen_random_uuid());
select tests.as_server();
select id as vault_event from public.push_events where recipient = :'ana_id' and kind = 'message' \gset
select is(
  (select row(q.method, q.url, q.headers ->> 'x-push-secret', convert_from(q.body, 'utf8')::jsonb)::text
     from net.http_request_queue q
    where convert_from(q.body, 'utf8')::jsonb -> 'event_ids' ? :'vault_event'),
  row('POST', 'http://function.example.test/functions/v1/push', 'test-webhook-secret',
      jsonb_build_object('event_ids', jsonb_build_array(:'vault_event')))::text,
  'with both, the statement''s events are posted to the function once with the secret, carrying only their ids');

-- ----------------------------------------------------- the function's calls

set local role service_role;
select is(
  (select row(d ->> 'kind', d ->> 'conversation_id', (d ->> 'wanted')::boolean, d ->> 'actor_first_name',
              jsonb_array_length(d -> 'subscriptions'))::text
     from public.push_delivery(:'vault_event') d),
  row('message', :'ab_conv'::text, true, 'Bea', 1)::text,
  'the function reads the event, the rules once more, her first name and Ana''s device');
select ok(position('Mit Vault' in public.push_delivery(:'vault_event')::text) = 0, 'never the message text');

reset role;
select id as ana_device from public.push_subscriptions where profile_id = :'ana_id' \gset
set local role service_role;
select public.push_delivered(:'vault_event', null, array[:'ana_device'::uuid]);
reset role;
select isnt((select sent_at from public.push_events where id = :'vault_event'), null, 'it marks the event sent');
select is((select count(*)::int from public.push_subscriptions where id = :'ana_device'), 0,
  'and a device the push service no longer knows is forgotten');
select is(public.push_delivery(:'vault_event'), null, 'a handled event is not handed out again');

-- The rules at send time: a block that came in between stops it.
select tests.act_as(:'ana_id');
select tests.device('ana-again');
select tests.act_as(:'bea_id');
select public.send_message(:'ab_conv', 'Kurz vor der Blockade', gen_random_uuid());
select tests.as_server();
select id as late_event from public.push_events where recipient = :'ana_id' and kind = 'message' and sent_at is null \gset
select tests.act_as(:'ana_id');
select public.block_member(:'bea_id');
select tests.as_server();
select is((public.push_delivery(:'late_event') ->> 'wanted')::boolean, false,
  'a block that came after the event stops it at send time');

-- ---------------------------------------------------------------- sweeping

insert into public.push_events (recipient, kind, actor, created_at)
  values (:'eva_id', 'request', :'ana_id', now() - interval '8 days');
select public.purge_push_events();
select is((select count(*)::int from public.push_events where recipient = :'eva_id' and created_at < now() - interval '7 days'),
  0, 'events older than seven days are swept');
select is(tests.events(:'eva_id', 'request', :'ana_id'), 1, 'younger ones stay');
select is((select schedule from cron.job where jobname = 'sweep-push-events'), '17 3 * * *', 'daily, by pg_cron');

-- ---------------------------------------------------- export and deletion

select tests.act_as(:'fay_id');
select is((select jsonb_array_length(public.export_my_data() -> 'push_devices')), 1, 'her export lists her devices');
select ok(position('push.example.test' in public.export_my_data()::text) = 0, 'never their addresses');
select public.delete_my_account();
select tests.as_server();
select is((select count(*)::int from public.push_subscriptions where profile_id = :'fay_id'), 0,
  'her devices go with her account');
select is((select count(*)::int from public.push_events where recipient = :'fay_id'), 0, 'and her events');

select * from finish();
rollback;
