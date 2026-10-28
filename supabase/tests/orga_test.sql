-- The Orga functions and the full date of birth (M5; #23, #24, #25, #26):
--   supabase test db
--
-- As real members and admins. Every Orga function refuses a member and a
-- visitor and works for an admin whose profile was never completed (the
-- owner's account). Birthdays: the next one in a range, across a new year, 29
-- February on the 28th in a common year. Weekends, invite codes (generated,
-- revoked, refused at signup, never readable by members), members, reports,
-- the log. Members never see a date of birth; she reads her own. Never
-- absolute counts: the seed's members, codes and reports are there too.

begin;
select plan(108);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('ORGATEST', 'orga tests', 100);

create or replace function tests.signup(p_email text, p_meta jsonb, p_confirmed boolean default true)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          p_email, '{"terms_accepted":true}'::jsonb || p_meta,
          case when p_confirmed then now() end, now(), now());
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
  reset role;
  perform set_config('request.jwt.claims', '', true);
end;
$$;

insert into public.weekends (id, title, starts_on, ends_on, location, volume)
  values ('0a0a0a0a-0000-4000-8000-000000000001', '', '2026-05-01', '2026-05-03', 'Eifel', 9201);

create or replace function tests.member(p_name text, p_birth date default '1985-06-15',
                                        p_complete boolean default true)
returns uuid language plpgsql as $$
declare v_id uuid;
begin
  v_id := tests.signup(lower(p_name) || '-' || gen_random_uuid() || '@example.com',
                       jsonb_build_object('name', p_name, 'invite_code', 'ORGATEST'));
  update public.profiles
     set birth_date = p_birth, city = 'Leipzig', lat = 51.3397, lng = 12.3731, genres = array['lyrik']
   where id = v_id;
  insert into public.profile_weekends (profile_id, weekend_id)
    values (v_id, '0a0a0a0a-0000-4000-8000-000000000001');
  insert into public.books (profile_id, kind, position, title) values (v_id, 'top', 1, 'Emma');
  if p_complete then
    update public.profiles set completed_at = now() where id = v_id;
  end if;
  return v_id;
end;
$$;

select tests.member('Ana', '1990-12-30') as ana_id \gset
select tests.member('Bea', '1991-01-02') as bea_id \gset
select tests.member('Lea', '2000-02-29') as lea_id \gset
select tests.member('Ines', '1985-06-15', false) as ines_id \gset
-- Orga: an admin who never fills in a profile, the way the owner's account is.
select tests.signup('orga-' || gen_random_uuid() || '@example.com', '{"invite_code":"ORGATEST"}'::jsonb) as orga_id \gset
update public.accounts set role = 'admin' where id = :'orga_id';
select email as orga_email from auth.users where id = :'orga_id' \gset
select email as bea_email from auth.users where id = :'bea_id' \gset

grant usage on schema tests to authenticated;

-- ------------------------------------------------------ members are refused

select tests.act_as(:'ana_id');
create temporary table orga_calls (call text) on commit drop;
grant select on orga_calls to authenticated;
insert into orga_calls values
  ('select public.admin_overview()'),
  ('select * from public.admin_birthdays(current_date, current_date + 7)'),
  ('select * from public.admin_weekends()'),
  ($$ select public.admin_save_weekend(null, '2027-01-01', '2027-01-02', 'Eifel', true) $$),
  ('select * from public.admin_weekend_attendees(''0a0a0a0a-0000-4000-8000-000000000001'')'),
  ('select * from public.admin_invites()'),
  ($$ select * from public.admin_create_invite('Neu', 5) $$),
  ('select public.admin_invite(gen_random_uuid())'),
  ('select public.admin_revoke_invite(gen_random_uuid())'),
  ('select * from public.admin_members()'),
  ('select public.admin_member(gen_random_uuid())'),
  ('select * from public.admin_reports()'),
  ('select public.admin_report(gen_random_uuid())'),
  ('select public.admin_resolve_report(gen_random_uuid())'),
  ('select public.ban_member(gen_random_uuid())'),
  ('select public.unban_member(gen_random_uuid())'),
  ('select * from public.admin_log_entries()');

select is((select count(*)::int from orga_calls), 17, 'seventeen Orga functions, each tried as a member');
select throws_ok(call, '42501', 'admin_only', 'a member is refused: ' || left(call, 60))
  from orga_calls order by call;
select ok(not exists (
  select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and (p.proname like 'admin\_%' or p.proname in ('ban_member', 'unban_member', 'my_role'))
     and p.proname not in ('admin_log_write')
     and has_function_privilege('anon', p.oid, 'execute')),
  'and a visitor may call none of them');
select ok(not exists (
  select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('admin_log_write', 'require_admin', 'account_label', 'invite_state',
                       'invite_code_suggestion', 'is_banned', 'email_banned')
     and has_function_privilege('authenticated', p.oid, 'execute')),
  'the helpers are the database''s own');

-- ----------------------------------------------------------- my_role

select is((select row(is_admin, is_host)::text from public.my_role()), row(false, false)::text,
  'my_role: a member is neither');
select tests.act_as(:'orga_id');
select is((select row(is_admin, is_host)::text from public.my_role()), row(true, false)::text,
  'an admin is an admin, without a profile');

-- ----------------------------------------------------------- the dates

select tests.act_as(:'ana_id');
select throws_ok($$ select birth_date from public.profiles where id = auth.uid() $$, '42501', null,
  'no member reads a date of birth from the table, not even her own');
select throws_ok($$ select * from public.profiles where id = auth.uid() $$, '42501', null,
  'nor with *');
select is(public.own_birth_date(), '1990-12-30'::date, 'she reads her own through own_birth_date()');
select ok(not exists (select 1 from public.member_profile(:'bea_id') m where m::text like '%1991-01-02%'),
  'the profile sheet carries the age, never the date');
select is((select age from public.member_profile(:'bea_id')),
  extract(year from age((now() at time zone 'Europe/Berlin')::date, date '1991-01-02'))::int,
  'the age is exact');
select ok(public.export_my_data()::text like '%1990-12-30%', 'her export holds her own date');
select ok(public.export_my_data()::text not like '%1991-01-02%', 'and no other member''s');

select is(public.birthday_in('2000-02-29', 2027), '2027-02-28'::date,
  'born on 29 February, her birthday is the 28th in a common year');
select is(public.birthday_in('2000-02-29', 2028), '2028-02-29'::date, 'and the 29th in a leap year');
select is(public.birthday_in('1990-12-30', 2026), '2026-12-30'::date, 'everybody else keeps her day');

-- ----------------------------------------------------------- birthdays

select tests.act_as(:'orga_id');
select is(
  (select array_agg(row(member_id, birthday, turning)::text order by birthday)
     from public.admin_birthdays('2026-12-28', '2027-01-05') where member_id in (:'ana_id', :'bea_id')),
  array[row(:'ana_id'::uuid, '2026-12-30'::date, 36)::text, row(:'bea_id'::uuid, '2027-01-02'::date, 36)::text],
  'birthdays across the new year, soonest first, with the age she turns');
select is((select row(birthday, turning)::text from public.admin_birthdays('2027-02-01', '2027-03-05')
            where member_id = :'lea_id'), row('2027-02-28'::date, 27)::text,
  '29 February on the 28th in a common year');
select is((select row(birthday, turning)::text from public.admin_birthdays('2028-02-01', '2028-03-05')
            where member_id = :'lea_id'), row('2028-02-29'::date, 28)::text,
  'and on the 29th in a leap year');
select ok(not exists (select 1 from public.admin_birthdays('2027-03-01', '2027-03-31') where member_id = :'lea_id'),
  'never twice, never on 1 March');
select ok(not exists (select 1 from public.admin_birthdays('2026-06-01', '2026-06-30') where member_id = :'ines_id'),
  'a member still in the wizard is not on the list');
select ok((select count(*) from public.admin_birthdays('2026-01-01', '2026-12-31') where member_id = :'ana_id') = 1,
  'a whole year: once each');
select throws_ok($$ select * from public.admin_birthdays('2026-01-02', '2026-01-01') $$,
  '23514', 'admin_range_invalid', 'a range ends after it starts');
select throws_ok($$ select * from public.admin_birthdays('2026-01-01', '2027-06-01') $$,
  '23514', 'admin_range_invalid', 'and is at most a year');
select is((select birth_date from public.admin_birthdays('2026-12-28', '2027-01-05') where member_id = :'ana_id'),
  '1990-12-30'::date, 'admins read the date');

-- ----------------------------------------------------------- weekends

select public.admin_save_weekend(null, current_date + 30, current_date + 32, '  Harz  ', true)
  as new_weekend \gset
select is((select row(title, state, attendees)::text from public.admin_weekends() where id = :'new_weekend'),
  row('Volume ' || (select max(volume) from public.weekends), 'upcoming', 0)::text,
  'a new weekend: no title typed, it is „Volume N“ of the next free number; upcoming, nobody yet');
select is((select row(state, attendees)::text from public.admin_weekends()
            where id = '0a0a0a0a-0000-4000-8000-000000000001'), row('past', 4)::text,
  'a past one counts who went (an unfinished profile too)');
select is(public.admin_save_weekend(:'new_weekend', current_date + 30, current_date + 32, 'Harz', false),
  :'new_weekend'::uuid, 'changing it keeps its id');
select is((select state from public.admin_weekends() where id = :'new_weekend'), 'retired', 'retired');
select throws_ok(format($$ select public.admin_save_weekend(%L, current_date, current_date, 'X') $$, :'new_weekend'),
  '23514', 'admin_weekend_location_invalid', 'a location is 2–80 characters');
select throws_ok($$ select public.admin_save_weekend(null, current_date, current_date, ' ') $$,
  '23514', 'admin_weekend_location_invalid', 'a blank one too');
select throws_ok($$ select public.admin_save_weekend(null, current_date, current_date - 1, 'Harz') $$,
  '23514', 'admin_weekend_dates_invalid', 'it ends after it starts');
select throws_ok($$ select public.admin_save_weekend(gen_random_uuid(), current_date, current_date, 'Harz') $$,
  'P0002', 'admin_weekend_unavailable', 'an unknown weekend is not saved');
select is((select array_agg(member_id order by member_id) from public.admin_weekend_attendees('0a0a0a0a-0000-4000-8000-000000000001')),
  (select array_agg(x order by x) from unnest(array[:'ana_id', :'bea_id', :'lea_id', :'ines_id']::uuid[]) x),
  'the attendees of a weekend');
select is((select completed from public.admin_weekend_attendees('0a0a0a0a-0000-4000-8000-000000000001')
            where member_id = :'ines_id'), false, 'with who has not finished');
select is((select array_agg(action order by id) from public.admin_log_entries(200) where target_id = :'new_weekend'),
  array['weekend_created', 'weekend_retired'], 'both changes are logged');

-- ----------------------------------------------------------- invite codes

select code as made_code, id as made_id
  from public.admin_create_invite('  Stille  ', 20, now() + interval '30 days',
                                  '0a0a0a0a-0000-4000-8000-000000000001') \gset
select is(:'made_code'::text, 'VOLUME9201', 'a weekend''s code defaults to its volume');
select is((select code from public.admin_create_invite(null, 5, null, '0a0a0a0a-0000-4000-8000-000000000001')),
  'VOLUME9201-2', 'taken, it is numbered');
select is((select code from public.admin_create_invite('Ein Zauberwald für uns', 5)),
  'ZAUBERWA' || to_char(now() at time zone 'Europe/Berlin', 'YY'),
  'from a label: its first word that says something');
select is((select code from public.admin_create_invite('Persönlich', 3, null, null, 'eigen-code-7')),
  'EIGEN-CODE-7', 'or her own, upper-cased');
select throws_ok($$ select * from public.admin_create_invite('x', 3, null, null, 'eigen-code-7') $$,
  '23505', 'admin_invite_code_taken', 'which must be free');
select throws_ok($$ select * from public.admin_create_invite('x', 3, null, null, 'a b') $$,
  '23514', 'admin_invite_code_invalid', 'and readable');
select throws_ok($$ select * from public.admin_create_invite('x', 0) $$,
  '23514', 'admin_invite_max_uses_invalid', 'at least one use');
select throws_ok($$ select * from public.admin_create_invite('x', 3, now() - interval '1 day') $$,
  '23514', 'admin_invite_expiry_past', 'an expiry in the future');
select throws_ok($$ select * from public.admin_create_invite('x', 3, null, gen_random_uuid()) $$,
  'P0002', 'admin_weekend_unavailable', 'a weekend that exists');
select is((select row(label, max_uses, uses, remaining, state, weekend_title, created_by)::text
             from public.admin_invites() where id = :'made_id'),
  row('Stille', 20, 0, 20, 'active', 'Volume 9201', :'orga_id'::uuid)::text,
  'the list: label, usage, remaining, state, weekend, who made it');

select tests.as_server();
select tests.signup('neu-' || gen_random_uuid() || '@example.com',
                    jsonb_build_object('invite_code', :'made_code', 'name', 'Neue')) as neu_id \gset
select tests.act_as(:'orga_id');
select is((select (e ->> 'member_id')::uuid from jsonb_array_elements(public.admin_invite(:'made_id') -> 'joined') e),
  :'neu_id'::uuid, 'who joined with it');
select is((select remaining from public.admin_invites() where id = :'made_id'), 19, 'and what is left');

select ok(public.admin_revoke_invite(:'made_id') is not null, 'an admin revokes a code');
select is((select state from public.admin_invites() where id = :'made_id'), 'revoked', 'it reads revoked');
select tests.act_as(:'ana_id');
select is(public.invite_code_valid(:'made_code'), false, 'the signup form calls it invalid');
select tests.as_server();
select throws_ok(
  format($$ select tests.signup('spaeter-' || gen_random_uuid() || '@example.com', '{"invite_code":"%s"}'::jsonb) $$,
         :'made_code'),
  '23514', 'invite_code_revoked', 'and the signup gate refuses it like an expired one');
select ok(exists (select 1 from public.accounts where id = :'neu_id'), 'who already joined stays');
select tests.act_as(:'orga_id');
select is(
  (select array_agg(action order by id) from public.admin_log_entries(200) where target_id = :'made_id'),
  array['invite_created', 'invite_revoked'], 'creating and revoking are logged');

select tests.act_as(:'ana_id');
select throws_ok($$ select code from public.invite_codes $$, '42501', null, 'codes stay unreadable to members');

-- ----------------------------------------------------------- members

select tests.act_as(:'orga_id');
select ok(exists (select 1 from public.admin_members('ana', 'all') where id = :'ana_id'),
  'the list finds a member by name');
select ok(exists (select 1 from public.admin_members(split_part(:'bea_email', '@', 1), 'all')
                   where id = :'bea_id'), 'and by address');
select ok(exists (select 1 from public.admin_members(null, 'incomplete') where id = :'ines_id'),
  'incomplete: a member still in the wizard');
select ok(not exists (select 1 from public.admin_members(null, 'incomplete') where id in (:'ana_id', :'orga_id')),
  'not a complete one, nor an admin without a profile');
select ok(exists (select 1 from public.admin_members(null, 'admin') where id = :'orga_id'), 'admin: the admins');
select throws_ok($$ select * from public.admin_members(null, 'alle') $$, '23514', 'admin_filter_invalid',
  'a filter is one of four');
select public.ban_member(:'bea_id');
select ok(exists (select 1 from public.admin_members(null, 'banned') where id = :'bea_id')
          and not exists (select 1 from public.admin_members(null, 'all') where id = :'bea_id'),
  'banned members are listed apart');
select public.unban_member(:'bea_id');

select is((select row(m ->> 'name', m ->> 'birth_date', m ->> 'role', (m ->> 'completed')::boolean,
                      m -> 'invite' ->> 'code', (m ->> 'reports')::int)::text
             from public.admin_member(:'ana_id') m),
  row('Ana', '1990-12-30', 'member', true, 'ORGATEST', 0)::text,
  'one member: name, date of birth, role, completed, invite, reports about her');
select ok((select (m ->> 'email') like 'ana-%' from public.admin_member(:'ana_id') m), 'and her address');
select is((select m -> 'missing' from public.admin_member(:'orga_id') m) ?& array['name', 'birth_date'], true,
  'an admin without a profile is there too, with what she never filled in');
select throws_ok($$ select public.admin_member(gen_random_uuid()) $$, 'P0002', 'admin_member_unavailable',
  'nobody unknown');

-- ----------------------------------------------------------- reports

select tests.as_server();
insert into public.connections (requester_id, addressee_id, status, responded_at)
  values (:'ana_id', :'bea_id', 'accepted', now());
select v.id as ab_conv from public.conversations v join public.connections c on c.id = v.connection_id
 where c.requester_id = :'ana_id' and c.addressee_id = :'bea_id' \gset
select tests.act_as(:'ana_id');
select public.send_message(:'ab_conv', 'Geheim', gen_random_uuid());
select public.report_member(:'bea_id', 'belaestigung', 'Hört nicht auf.', :'ab_conv');
select tests.act_as(:'orga_id');
select id as report_id from public.admin_reports() where reporter_id = :'ana_id' and reported_id = :'bea_id' \gset
select is((select row(r ->> 'reason', r ->> 'note', (r ->> 'from_chat')::boolean, r -> 'reporter' ->> 'name',
                      r -> 'reported' ->> 'name')::text
             from public.admin_report(:'report_id') r),
  row('belaestigung', 'Hört nicht auf.', true, 'Ana', 'Bea')::text,
  'a report: reason, note, from a chat, who and whom');
select ok(public.admin_report(:'report_id')::text not like '%Geheim%', 'never a word of the chat');
select ok(not (public.admin_report(:'report_id') ? 'conversation_id'), 'not even which conversation');
select throws_ok(format($$ select * from public.conversation_messages(%L) $$, :'ab_conv'),
  '23514', 'message_conversation_unavailable', 'and the admin cannot open the chat');
select is((select (m ->> 'open_reports')::int from public.admin_member(:'bea_id') m), 1,
  'the member''s page counts the report about her');
select (public.admin_overview() ->> 'reports_open')::int as open_before \gset
select ok(public.admin_resolve_report(:'report_id') is not null, 'an admin resolves it');
select is((select row(resolved_by, resolved_by_name)::text from public.admin_reports(true) where id = :'report_id'),
  row(:'orga_id'::uuid, :'orga_email'::text)::text,
  'by whom: her address, as she has no name');
select is((public.admin_overview() ->> 'reports_open')::int, :open_before - 1, 'one open report fewer');
select ok(not exists (select 1 from public.admin_reports() where id = :'report_id'), 'it left the open queue');
select is(public.admin_resolve_report(:'report_id'), (select resolved_at from public.reports where id = :'report_id'),
  'resolving again keeps the first moment');
select tests.as_server();
delete from auth.users where id = :'ana_id';
select tests.act_as(:'orga_id');
select is((select r -> 'reporter' from public.admin_report(:'report_id') r), 'null'::jsonb,
  'a report by a member who left stays, anonymous');
select throws_ok($$ select public.admin_report(gen_random_uuid()) $$, 'P0002', 'admin_report_unavailable',
  'an unknown report');

-- ----------------------------------------------------------- overview

select ok(public.admin_overview() ?& array['members_complete', 'members_new_this_week', 'members_incomplete',
                                           'members_banned', 'reports_open', 'invites_active',
                                           'birthdays_today', 'birthdays_this_week', 'next_weekend'],
  'the overview: counts, birthdays, the next weekend');
select (public.admin_overview() ->> 'members_banned')::int as banned_before \gset
select public.ban_member(:'lea_id');
select is((public.admin_overview() ->> 'members_banned')::int, :banned_before + 1, 'counts a ban');
select public.unban_member(:'lea_id');
select tests.as_server();
update public.profiles set birth_date = ((now() at time zone 'Europe/Berlin')::date - interval '30 years')::date
 where id = :'lea_id';
select tests.act_as(:'orga_id');
select is((select (e ->> 'turning')::int from jsonb_array_elements(public.admin_overview() -> 'birthdays_today') e
            where (e ->> 'member_id')::uuid = :'lea_id'), 30, 'today''s birthdays, with the age she turns');
select ok(not exists (select 1 from jsonb_array_elements(public.admin_overview() -> 'birthdays_this_week') e
                       where (e ->> 'member_id')::uuid = :'lea_id'), 'and not again in the week');
-- The next weekend is the weekend still to come, not the last one in the seed's calendar. The seed's
-- dates are the real retreat dates (spec 10) and one day all lie in the past, so the assertion brings
-- its own weekend instead: one a month ahead, one ten days behind. Every other weekend still ahead is
-- retired for the length of this transaction, so the one a month ahead is the next one by a margin.
select tests.as_server();
select ((now() at time zone 'Europe/Berlin')::date) as today \gset
update public.weekends set is_active = false where is_active and ends_on >= :'today';
insert into public.weekends (id, title, starts_on, ends_on, location, is_active, volume) values
  ('0a0a0a0a-0000-4000-8000-0000000000a1', '', :'today'::date + 30, :'today'::date + 32, 'Harz', true, 9901),
  ('0a0a0a0a-0000-4000-8000-0000000000a2', '', :'today'::date - 10, :'today'::date - 8, 'Harz', true, 9902);
select tests.act_as(:'orga_id');
select is((public.admin_overview() -> 'next_weekend' ->> 'id')::uuid,
  '0a0a0a0a-0000-4000-8000-0000000000a1'::uuid, 'the next weekend is the one still to come');
select ok((public.admin_overview() -> 'next_weekend' ->> 'id')::uuid
            <> '0a0a0a0a-0000-4000-8000-0000000000a2'::uuid,
  'and never one that already happened');

-- Issue #48: "Neu diese Woche" is "Mitglieder" over a window — complete profiles, not every
-- account of the last seven days. A member still in the wizard, however new, is only
-- "Profil unvollständig" (?ansicht=unvollstaendig).
select (public.admin_overview() ->> 'members_new_this_week')::int as new_before \gset
select tests.as_server();
select tests.member('Nora') as nora_id \gset
select tests.act_as(:'orga_id');
select is((public.admin_overview() ->> 'members_new_this_week')::int, :new_before + 1,
  'a completed profile of this week counts');
select tests.as_server();
select tests.member('Uta', '1988-03-14', false) as uta_id \gset
select tests.act_as(:'orga_id');
select is((public.admin_overview() ->> 'members_new_this_week')::int, :new_before + 1,
  'a new account still in the wizard does not');
select ok((public.admin_overview() ->> 'members_new_this_week')::int
            <= (public.admin_overview() ->> 'members_complete')::int,
  'so the figure beside "Mitglieder" can never be the larger one');

-- ----------------------------------------------------------- the log

select is((select actor_name from public.admin_log_entries(200) where target_id = :'made_id' and action = 'invite_created'),
  :'orga_email'::text, 'the Protokoll: who');
select ok((select array_agg(action) from public.admin_log_entries(200) where target_id = :'lea_id')
          @> array['member_banned', 'member_unbanned'], 'what, about whom');
select is((select count(*)::int from public.admin_log_entries(1)), 1, 'a page as long as asked');
select tests.as_server();
select min(at) as first_at from public.admin_log \gset
select tests.act_as(:'orga_id');
select ok(not exists (select 1 from public.admin_log_entries(50, :'first_at')),
  'and older than a moment, nothing before the first line');
select tests.act_as(:'lea_id');
select throws_ok($$ select * from public.admin_log $$, '42501', null, 'members do not read the log');

select * from finish();
rollback;
