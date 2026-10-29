-- The Orga's morning push about today's birthdays (20270513120000_birthday_reminder.sql):
--   supabase test db
--
-- Who hears it: an admin (not banned) with a device and the switch „Geburtstage der Mitglieder“ on (the host is an admin:
-- accounts_host_is_admin), never a member, never for her own birthday. Who is named: complete profile with a birth date, not banned, not hidden,
-- not deleted (and asked again when the push is sent). Once per admin and day. Counts are of named rows only.

begin;
select plan(28);

create schema if not exists tests;

insert into public.invite_codes (code, label, max_uses) values ('BDAYPUSH', 'birthday push tests', 200);

-- p_born: her birth date; p_device: a push device each
create or replace function tests.member(p_name text, p_born date default null, p_device boolean default true, p_complete boolean default true)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          lower(p_name) || '-' || v_id || '@example.com',
          jsonb_build_object('terms_accepted', true, 'invite_code', 'BDAYPUSH', 'name', p_name),
          now(), now(), now());
  update public.profiles
     set birth_date = p_born, city = 'Leipzig', lat = 51.3397, lng = 12.3731, genres = array['lyrik']
   where id = v_id;
  insert into public.books (profile_id, kind, position, title) values (v_id, 'top', 1, 'Emma');
  if p_complete then
    update public.profiles set completed_at = now() where id = v_id;
  end if;
  if p_device then
    insert into public.push_subscriptions (profile_id, endpoint, p256dh, auth)
    values (v_id, 'https://push.example.test/' || v_id, repeat('B', 87), repeat('a', 22));
  end if;
  return v_id;
end;
$$;

create or replace function tests.events(p_recipient uuid)
returns integer language sql security definer as $$
  select count(*)::int from public.push_events where recipient = p_recipient and kind = 'birthday';
$$;

create or replace function tests.bday(p_years integer)
returns date language sql as $$
  select ((now() at time zone 'Europe/Berlin')::date - make_interval(years => p_years))::date;
$$;

create or replace function tests.act_as(p_id uuid)
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
  set local role authenticated;
end;
$$;

grant usage on schema tests to authenticated;
grant execute on all functions in schema tests to authenticated;

-- Nobody else has a birthday today (the seed's members), so the cases below are the whole day.
update public.profiles set birth_date = tests.bday(40) + 3 where birth_date is not null;

select tests.member('Mira Hoffmann', tests.bday(34), false) as mira \gset
select tests.member('Jonas Weber', tests.bday(29), false)   as jonas \gset
select tests.member('Bann Bruno', tests.bday(40), false)    as bann \gset
select tests.member('Hidden Hanna', tests.bday(41), false)  as hidden \gset
select tests.member('Nora Unfertig', tests.bday(36), false, false) as nora \gset
select tests.member('Gone Gabi', tests.bday(50), false)     as gone \gset
select tests.member('Ida Admin', tests.bday(40) + 3)    as ida \gset
select tests.member('Hedda Admin', tests.bday(40) + 3)  as hedda \gset
select tests.member('Gerda Admin', tests.bday(40) + 3)  as gerda \gset
select tests.member('Hilde Host', tests.bday(40) + 3)   as hilde \gset
select tests.member('Lena Member', tests.bday(40) + 3)  as lena \gset
select tests.member('Dora Admin', tests.bday(40) + 3, false) as dora \gset

update public.accounts set role = 'admin' where id in (:'ida', :'hedda', :'gerda', :'dora', :'hidden', :'hilde');
update public.accounts set banned_at = now() where id in (:'bann', :'gerda');
update public.accounts set hidden = true where id = :'hidden';
update public.accounts set is_host = false where is_host;
update public.accounts set is_host = true where id = :'hilde';

-- ------------------------------------------------------------------ the switch

select tests.act_as(:'hedda');
select is((select birthdays from public.get_notification_prefs()), true, '„Geburtstage der Mitglieder“ is on by default');
select is((select birthdays from public.set_notification_prefs(p_birthdays := false)), false, 'and turns off');
select is((select messages from public.get_notification_prefs()), true, 'turning it off leaves the others');
select is(public.export_my_data() #>> '{notification_prefs,birthdays}', 'false', 'the export lists the switch');
reset role;

-- ------------------------------------------------------------------ the morning run

select public.birthday_push_enqueue() as n \gset
select is(tests.events(:'ida'), 1, 'an admin with a device and the switch on hears of today''s birthdays');
select is(tests.events(:'hedda'), 0, 'not an admin who turned the switch off');
select is(tests.events(:'gerda'), 0, 'not a banned admin');
select is(tests.events(:'dora'), 0, 'not an admin without a device');
select is(tests.events(:'hilde'), 1, 'the host does: she is an admin (accounts_host_is_admin), the Orga''s too');
select is(tests.events(:'lena'), 0, 'not a member');
select is((select count(*)::int from public.push_events where kind = 'birthday' and actor is null and post_id is null and conversation_id is null
                  and recipient in (:'ida', :'hedda', :'gerda', :'dora', :'hilde', :'lena')),
  2, 'the event has no actor, no post, no conversation: who is named is asked when it is sent');

-- once per day: a rerun (the cron at 06:00 and 07:00 UTC, or twice at once) writes nothing
select is(public.birthday_push_enqueue(), 0, 'a second run on the same day writes nothing');
select is(tests.events(:'ida'), 1, 'so she has one push for the day');

-- but yesterday's does not stand in the way of today's
update public.push_events set created_at = created_at - interval '1 day' where recipient = :'ida' and kind = 'birthday';
select is(public.birthday_push_enqueue() >= 1, true, 'yesterday''s event is no obstacle');
select is(tests.events(:'ida'), 2, 'a new day, a new push');
delete from public.push_events where recipient = :'ida' and kind = 'birthday' and created_at < now() - interval '12 hours';

-- ------------------------------------------------------------------ who is named

set local role service_role;
select is(
  (select d -> 'birthdays' from public.push_delivery((select id from public.push_events where recipient = :'ida' and kind = 'birthday')) d),
  '[{"age": 50, "first_name": "Gone"}, {"age": 29, "first_name": "Jonas"}, {"age": 34, "first_name": "Mira"}]'::jsonb,
  'the function reads the first names and the ages: complete, not banned, not hidden (no Bruno, no Hanna, no unfinished Nora)');
select is((select (d ->> 'wanted')::boolean from public.push_delivery((select id from public.push_events where recipient = :'ida' and kind = 'birthday')) d),
  true, 'and the push is wanted');
reset role;

-- somebody deleted her account since the morning's event was written
delete from auth.users where id = :'gone';
-- somebody was banned since
update public.accounts set banned_at = now() where id = :'jonas';
set local role service_role;
select is(
  (select d -> 'birthdays' from public.push_delivery((select id from public.push_events where recipient = :'ida' and kind = 'birthday')) d),
  '[{"age": 34, "first_name": "Mira"}]'::jsonb,
  'a member banned (or deleted) since is no longer named when it is sent');
reset role;

-- her own birthday is not told to her
update public.accounts set role = 'admin' where id = :'mira';
insert into public.push_subscriptions (profile_id, endpoint, p256dh, auth)
values (:'mira', 'https://push.example.test/' || :'mira', repeat('B', 87), repeat('a', 22));
select public.birthday_push_enqueue();
select is(tests.events(:'mira'), 0, 'an admin whose birthday is the only one today hears nothing');
update public.profiles set birth_date = tests.bday(31) where id = :'jonas';
update public.accounts set banned_at = null where id = :'jonas';
update public.accounts set role = 'admin' where id = :'jonas';
insert into public.push_subscriptions (profile_id, endpoint, p256dh, auth)
values (:'jonas', 'https://push.example.test/' || :'jonas', repeat('B', 87), repeat('a', 22));
select public.birthday_push_enqueue();
select is(tests.events(:'jonas'), 1, 'an admin with a birthday of her own hears of the others');
set local role service_role;
select is(
  (select d -> 'birthdays' from public.push_delivery((select id from public.push_events where recipient = :'jonas' and kind = 'birthday')) d),
  '[{"age": 34, "first_name": "Mira"}]'::jsonb,
  'without herself');
reset role;

-- everybody gone: the event is no longer wanted
update public.accounts set banned_at = now() where id = :'mira';
set local role service_role;
select is((select (d ->> 'wanted')::boolean from public.push_delivery((select id from public.push_events where recipient = :'jonas' and kind = 'birthday')) d),
  false, 'a day with nobody left to name is not sent');
reset role;

-- a switch turned off since
update public.accounts set banned_at = null where id = :'mira';
select tests.act_as(:'ida');
select public.set_notification_prefs(p_birthdays := false);
reset role;
set local role service_role;
select is((select (d ->> 'wanted')::boolean from public.push_delivery((select id from public.push_events where recipient = :'ida' and kind = 'birthday')) d),
  false, 'a switch turned off since is seen by the function before it sends');
reset role;

-- ------------------------------------------------------------------ nobody has a birthday

update public.profiles set birth_date = tests.bday(40) + 3 where completed_at is not null;
delete from public.push_events where kind = 'birthday';
select is(public.birthday_push_enqueue(), 0, 'a day without a birthday writes nothing');

-- ------------------------------------------------------------------ rules and doors

select is(public.push_wanted(:'lena', null, 'birthday'), false, 'push_wanted: a member is never to hear it');
select is(public.push_wanted(:'hilde', null, 'birthday'), true, 'the host is an admin, so she is');
select ok(not has_function_privilege('authenticated', 'public.birthday_push_run()', 'execute')
      and not has_function_privilege('authenticated', 'public.birthday_push_enqueue()', 'execute')
      and not has_function_privilege('authenticated', 'public.birthday_members(date, uuid)', 'execute'),
  'the run, the enqueue and the list are the database''s own');
select is((select schedule from cron.job where jobname = 'birthday-push'), '0 6,7 * * *',
  'the cron job runs at 06:00 and 07:00 UTC, whichever is 08:00 in Berlin');

select * from finish();
rollback;
