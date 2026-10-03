-- Notification settings (#21):
--   supabase test db
--
-- As real members: three switches, all on until she turns one off, read and
-- written only by her through get_/set_notification_prefs(); a null leaves a
-- switch as it is. Nobody reads anybody else's. Counts are of named rows only.

begin;
select plan(12);

create schema if not exists tests;

insert into public.invite_codes (code, label, max_uses) values ('NOTIFY', 'notification tests', 50);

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

-- Notifications need no finished profile: a member who just signed up has settings too.
select tests.signup('ana-' || gen_random_uuid() || '@example.com', '{"name":"Ana","invite_code":"NOTIFY"}') as ana_id \gset
select tests.signup('bea-' || gen_random_uuid() || '@example.com', '{"name":"Bea","invite_code":"NOTIFY"}') as bea_id \gset
grant usage on schema tests to authenticated;

select tests.act_as(:'ana_id');
select throws_ok($$ select * from public.notification_prefs $$, '42501', null,
  'the table is nobody''s to read directly');
select throws_ok(format($$ insert into public.notification_prefs (profile_id) values (%L) $$, :'ana_id'),
  '42501', null, 'nor to write');
select ok(not has_function_privilege('anon', 'public.get_notification_prefs()', 'execute'),
  'a visitor has no settings');

select is((select row(requests, messages, accepts, updated_at)::text from public.get_notification_prefs()),
  row(true, true, true, null::timestamptz)::text, 'all on until she changes something');

select is((select row(requests, messages, accepts)::text from public.set_notification_prefs(p_messages => false)),
  row(true, false, true)::text, 'one switch off; the others stay as they were');
select is((select row(requests, messages, accepts)::text from public.get_notification_prefs()),
  row(true, false, true)::text, 'and it is kept');
select isnt((select updated_at from public.get_notification_prefs()), null, 'with the moment she changed it');
select is((select row(requests, messages, accepts)::text
             from public.set_notification_prefs(p_requests => false, p_accepts => false)),
  row(false, false, false)::text, 'two more off at once');
select is((select row(requests, messages, accepts)::text from public.set_notification_prefs()),
  row(false, false, false)::text, 'nothing given changes nothing');
select is((select row(requests, messages, accepts)::text from public.set_notification_prefs(true, true, true)),
  row(true, true, true)::text, 'and all back on');

select tests.act_as(:'bea_id');
select public.set_notification_prefs(p_requests => false);
select tests.act_as(:'ana_id');
select is((select requests from public.get_notification_prefs()), true, 'Bea''s settings are hers alone');

reset role;
delete from auth.users where id = :'bea_id';
select is((select count(*)::int from public.notification_prefs where profile_id = :'bea_id'), 0,
  'they go with her account');

select * from finish();
rollback;
