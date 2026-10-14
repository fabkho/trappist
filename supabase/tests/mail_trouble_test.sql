-- The Orga hears when the sign-in mail has trouble (docs/plans/mail-fallback.md, "Telling the Orga"):
--   supabase test db
--
-- mail_trouble_report (service role only): the Protokoll line (no actor, the recipient's account id, the providers'
-- answers and nothing else), the push to the admins who want it (Resend's cap, another fallback, a failure), at most
-- one per kind and hour, what a member never gets; admin_mail_status; the switch `orga_mail`.

begin;
select plan(35);

create schema if not exists tests;

insert into public.invite_codes (code, label, max_uses) values ('MAILTROUBLE', 'mail trouble tests', 50);

create or replace function tests.member(p_name text)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          lower(p_name) || '-' || v_id || '@example.com',
          jsonb_build_object('terms_accepted', true, 'invite_code', 'MAILTROUBLE', 'name', p_name),
          now(), now(), now());
  update public.profiles
     set birth_date = '1985-06-15', city = 'Leipzig', lat = 51.3397, lng = 12.3731, genres = array['lyrik']
   where id = v_id;
  insert into public.books (profile_id, kind, position, title) values (v_id, 'top', 1, 'Emma');
  update public.profiles set completed_at = now() where id = v_id;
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

create or replace function tests.device(p_name text)
returns void language sql as $$
  select public.save_push_subscription('https://push.example.test/' || p_name || '-' || gen_random_uuid(),
                                       repeat('B', 87), repeat('a', 22), 'Testbrowser ' || p_name);
$$;

create or replace function tests.events(p_recipient uuid, p_kind text)
returns integer language sql security definer as $$
  select count(*)::int from public.push_events where recipient = p_recipient and kind = p_kind;
$$;

grant usage on schema tests to authenticated;
grant execute on all functions in schema tests to authenticated;

-- Olga and Nina organise and have a device; Quirin organises with the switch off; Rosa organises without a device;
-- Bert organises and is banned; Mia is a member with a device.
select tests.member('Olga')   as olga_id   \gset
select tests.member('Nina')   as nina_id   \gset
select tests.member('Quirin') as quirin_id \gset
select tests.member('Rosa')   as rosa_id   \gset
select tests.member('Bert')   as bert_id   \gset
select tests.member('Mia')    as mia_id    \gset
update public.accounts set role = 'admin' where id in (:'olga_id', :'nina_id', :'quirin_id', :'rosa_id', :'bert_id');
select tests.act_as(:'olga_id');   select tests.device('olga');
select tests.act_as(:'nina_id');   select tests.device('nina');
select tests.act_as(:'quirin_id'); select tests.device('quirin');
select public.set_notification_prefs(p_orga_mail => false);
select tests.act_as(:'bert_id');   select tests.device('bert');
select tests.act_as(:'mia_id');    select tests.device('mia');
reset role;
update public.accounts set banned_at = now() where id = :'bert_id';
delete from vault.secrets where name in ('push_function_url', 'push_webhook_secret');
delete from public.admin_log where action in ('mail_fallback', 'mail_failed');

-- ------------------------------------------------------------------- who may

select ok(not has_function_privilege('anon', 'public.mail_trouble_report(text, jsonb, uuid)', 'execute'), 'anon cannot report');
select ok(not has_function_privilege('authenticated', 'public.mail_trouble_report(text, jsonb, uuid)', 'execute'),
  'nor can a member or an admin: the line is written by the function alone');
select ok(has_function_privilege('service_role', 'public.mail_trouble_report(text, jsonb, uuid)', 'execute'), 'the Edge Function can');
select ok(not has_function_privilege('anon', 'public.admin_mail_status()', 'execute'), 'anon does not read the status');

-- ------------------------------------------------- Resend's day is over → Brevo

select public.mail_trouble_report('mail_fallback',
  '[{"provider":"resend","status":429,"reason":"daily_quota_exceeded"},{"provider":"brevo","status":201,"reason":"sent"}]'::jsonb,
  :'mia_id');

select is((select count(*)::int from public.admin_log where action = 'mail_fallback'), 1, 'one Protokoll line');
select is((select row(actor_id, actor_label, target_id, target_label)::text from public.admin_log where action = 'mail_fallback'),
  row(null::uuid, null::text, :'mia_id'::uuid, null::text)::text, 'no actor, the recipient''s account id, no name or address');
select is((select detail from public.admin_log where action = 'mail_fallback'),
  '{"attempts":[{"reason":"daily_quota_exceeded","status":429,"provider":"resend"},{"reason":"sent","status":201,"provider":"brevo"}]}'::jsonb,
  'what each provider answered: name, status, word');

select is(tests.events(:'olga_id', 'orga_mail_cap'), 1, 'an admin with a device hears that Resend''s limit is reached');
select is(tests.events(:'nina_id', 'orga_mail_cap'), 1, 'every such admin does');
select is(tests.events(:'quirin_id', 'orga_mail_cap'), 0, 'not the one who turned the switch off');
select is(tests.events(:'rosa_id', 'orga_mail_cap'), 0, 'not an admin without a device');
select is(tests.events(:'bert_id', 'orga_mail_cap'), 0, 'not a banned admin');
select is(tests.events(:'mia_id', 'orga_mail_cap'), 0, 'never a member');
select is((select actor from public.push_events where kind = 'orga_mail_cap' and recipient = :'olga_id'), null,
  'the event has no actor, no conversation, no post');
select is((select public.push_delivery(id) ->> 'wanted' from public.push_events where kind = 'orga_mail_cap' and recipient = :'olga_id'),
  'true', 'and it is still wanted when the function sends it');

-- ------------------------------------------------------------------ throttle

select public.mail_trouble_report('mail_fallback',
  '[{"provider":"resend","status":429,"reason":"daily_quota_exceeded"},{"provider":"brevo","status":201,"reason":"sent"}]'::jsonb, null);
select is((select count(*)::int from public.admin_log where action = 'mail_fallback'), 2, 'every fallback is a line in the Protokoll');
select is((select count(*)::int from public.push_events where kind = 'orga_mail_cap'), 2, 'but the second one within the hour sends no push');

select public.mail_trouble_report('mail_fallback',
  '[{"provider":"resend","status":503,"reason":"service_unavailable"},{"provider":"brevo","status":201,"reason":"sent"}]'::jsonb, null);
select is(tests.events(:'olga_id', 'orga_mail_fallback'), 1, 'another reason is its own kind, with its own hour');

select public.mail_trouble_report('mail_failed',
  '[{"provider":"resend","status":429,"reason":"daily_quota_exceeded"},{"provider":"brevo","status":401,"reason":"unauthorized"}]'::jsonb,
  :'mia_id');
select is(tests.events(:'olga_id', 'orga_mail_failed'), 1, 'neither provider sent: the third kind, pushed at once');
select public.mail_trouble_report('mail_failed', '[]'::jsonb, null);
select is(tests.events(:'olga_id', 'orga_mail_failed'), 1, 'and also once an hour');

update public.push_events set created_at = now() - interval '61 minutes' where kind = 'orga_mail_cap';
select public.mail_trouble_report('mail_fallback',
  '[{"provider":"resend","status":429,"reason":"daily_quota_exceeded"},{"provider":"brevo","status":201,"reason":"sent"}]'::jsonb, null);
select is(tests.events(:'olga_id', 'orga_mail_cap'), 2, 'an hour later the next one pushes again');

-- ------------------------------------------------------- only what is expected

select public.mail_trouble_report('mail_failed',
  '[{"provider":"mailgun","status":500,"reason":"x"},
    {"provider":"resend","status":99999,"reason":"Not A Word!"},
    {"provider":"resend","status":"500","reason":"application_error","email":"mia@example.com","code":"482913"},
    {"provider":"brevo","status":null,"reason":"timeout","body":"<p>482913</p>"}]'::jsonb,
  gen_random_uuid());
select is((select detail from public.admin_log where action = 'mail_failed' order by id desc limit 1),
  '{"attempts":[{"reason":"application_error","status":500,"provider":"resend"},{"reason":"timeout","status":null,"provider":"brevo"}]}'::jsonb,
  'an unknown provider or a sentence instead of a word is dropped, nothing but provider, status and word is kept (no address, no code)');
select is((select target_id from public.admin_log where action = 'mail_failed' order by id desc limit 1), null,
  'an account id that does not exist is not kept');
select is((select count(*)::int from public.admin_log where detail::text like '%482913%' or detail::text like '%@%'), 0,
  'no code and no address anywhere in the Protokoll');
select public.mail_trouble_report('mail_fallback', '"not an array"'::jsonb, null);
select is((select detail from public.admin_log where action = 'mail_fallback' order by id desc limit 1), '{"attempts":[]}'::jsonb,
  'a garbled body still writes the line, without attempts');
select throws_ok($$ select public.mail_trouble_report('post_deleted', '[]'::jsonb, null) $$, 'mail_trouble_kind',
  'only the two mail kinds can be written');

-- ----------------------------------------------------------- what the Orga reads

select count(*)::int as lines from public.admin_log where action in ('mail_fallback', 'mail_failed') \gset
select tests.act_as(:'olga_id');
select is((select count(*)::int from public.admin_log_entries(200) e where e.action in ('mail_fallback', 'mail_failed') and e.actor_name is null),
  :lines,
  'the Protokoll lists them, with no actor name');
select is((select row(s ->> 'fallback_today', s ->> 'failed_today')::text from (select public.admin_mail_status() as s) x),
  row('5', '3')::text, 'and the home line counts today''s: 5 fallbacks, 3 failures');
reset role;
update public.admin_log set at = now() - interval '2 days' where action = 'mail_failed';
select tests.act_as(:'olga_id');
select is((select row(s ->> 'fallback_today', s ->> 'failed_today')::text from (select public.admin_mail_status() as s) x),
  row('5', '0')::text, 'older ones do not count');
select tests.act_as(:'mia_id');
select throws_ok($$ select public.admin_mail_status() $$, 'admin_only', 'a member does not read it');
reset role;

-- ------------------------------------------------------------------- switch

select tests.act_as(:'olga_id');
select is((select orga_mail from public.get_notification_prefs()), true, 'on by default');
select is((select orga_mail from public.set_notification_prefs(p_orga_mail => false)), false, 'an admin turns it off');
select is((select messages from public.get_notification_prefs()), true, 'the others stay as they were');
select is(((select public.export_my_data()) #>> '{notification_prefs,orga_mail}'), 'false', 'her export lists the switch');
reset role;
delete from public.push_events where kind like 'orga_mail_%';
select public.mail_trouble_report('mail_failed', '[]'::jsonb, null);
select is(tests.events(:'olga_id', 'orga_mail_failed'), 0, 'with it off she hears nothing');

select * from finish();
rollback;
