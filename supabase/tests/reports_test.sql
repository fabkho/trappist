-- Reporting (#20):
--   supabase test db
--
-- As real members: a member reports another with a known reason, an optional
-- note and optionally their conversation; the report is written, but she
-- cannot read it back, the reported member never learns of it (no row, no
-- event), and only an admin reads reports (the table and admin_reports()).
-- At most five reports per member per day. Counts are of named rows only.

begin;
select plan(28);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('REPORTS', 'report tests', 50);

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

insert into public.weekends (id, title, starts_on, ends_on, location)
  values ('4e904e90-0000-4000-8000-000000000001', 'Meldewochenende', '2026-05-01', '2026-05-03', 'Eifel');

create or replace function tests.member(p_name text)
returns uuid language plpgsql as $$
declare v_id uuid;
begin
  v_id := tests.signup(lower(p_name) || '-' || gen_random_uuid() || '@example.com',
                       jsonb_build_object('name', p_name, 'invite_code', 'REPORTS'));
  update public.profiles
     set birth_date = '1985-06-15', city = 'Leipzig', lat = 51.3397, lng = 12.3731, genres = array['lyrik']
   where id = v_id;
  insert into public.profile_weekends (profile_id, weekend_id)
    values (v_id, '4e904e90-0000-4000-8000-000000000001');
  insert into public.books (profile_id, kind, position, title) values (v_id, 'top', 1, 'Emma');
  update public.profiles set completed_at = now() where id = v_id;
  return v_id;
end;
$$;

select tests.member('Ana')  as ana_id \gset
select tests.member('Bea')  as bea_id \gset
select tests.member('Cleo') as cleo_id \gset
select tests.member('Rita') as rita_id \gset
select tests.member('Olga') as olga_id \gset
-- Olga organises: made admin the way the README says, without a JWT.
update public.accounts set role = 'admin' where id = :'olga_id';
grant usage on schema tests to authenticated;

-- Ana and Bea are connected; Bea and Cleo too.
insert into public.connections (requester_id, addressee_id, status, responded_at)
  values (:'ana_id', :'bea_id', 'accepted', now()), (:'bea_id', :'cleo_id', 'accepted', now());
select v.id as ab_conv from public.conversations v join public.connections c on c.id = v.connection_id
 where c.requester_id = :'ana_id' and c.addressee_id = :'bea_id' \gset
select v.id as bc_conv from public.conversations v join public.connections c on c.id = v.connection_id
 where c.requester_id = :'bea_id' and c.addressee_id = :'cleo_id' \gset

-- ----------------------------------------------------------------- writing

select tests.act_as(:'ana_id');
select throws_ok(
  format($$ insert into public.reports (reporter_id, reported_id, reason) values (%L, %L, 'spam') $$,
         :'ana_id', :'bea_id'),
  '42501', null, 'a member cannot write a report herself');
select ok(not has_function_privilege('anon', 'public.report_member(uuid, text, text, uuid)', 'execute'),
  'a visitor cannot report anybody');

select throws_ok(format($$ select public.report_member(%L, 'spam') $$, :'ana_id'),
  '23514', 'report_self', 'nobody reports herself');
select throws_ok(format($$ select public.report_member(%L, 'langweilig') $$, :'bea_id'),
  '23514', 'report_reason_invalid', 'a reason must be one of the keys');
select throws_ok(format($$ select public.report_member(%L, null) $$, :'bea_id'),
  '23514', 'report_reason_invalid', 'and there must be one');
select throws_ok(format($$ select public.report_member(%L, 'sonstiges', %L) $$, :'bea_id', repeat('x', 1001)),
  '23514', 'report_note_too_long', 'a note of more than 1000 characters is refused');
select throws_ok(format($$ select public.report_member(%L, 'spam') $$, gen_random_uuid()),
  '23514', 'report_member_unavailable', 'nobody who does not exist');
select throws_ok(format($$ select public.report_member(%L, 'belaestigung', null, %L) $$, :'bea_id', :'bc_conv'),
  '23514', 'report_conversation_invalid', 'a conversation she is not part of cannot be attached');
select throws_ok(format($$ select public.report_member(%L, 'belaestigung', null, %L) $$, :'cleo_id', :'ab_conv'),
  '23514', 'report_conversation_invalid', 'nor hers with somebody else');

select lives_ok(
  format($$ select public.report_member(%L, 'belaestigung', %L, %L) $$, :'bea_id', '  Sie hört nicht auf.  ', :'ab_conv'),
  'Ana reports Bea, with a note and their conversation');
select lives_ok(format($$ select public.report_member(%L, 'spam', '   ') $$, :'cleo_id'),
  'and Cleo, with a blank note');

select is((select count(*)::int from public.reports where reporter_id = :'ana_id'), 0,
  'she cannot read her reports back');

-- ----------------------------------------------- the reported never learns

select tests.act_as(:'bea_id');
select is((select count(*)::int from public.reports where reported_id = :'bea_id'), 0,
  'Bea reads no report about her');
select throws_ok($$ select * from public.admin_reports() $$, '42501', 'admin_only', 'and cannot ask the queue');
reset role;
select is((select count(*)::int from realtime.messages
            where topic = public.member_topic(:'bea_id') and payload::text like '%' || :'ana_id' || '%'
              and event not in ('inbox.changed', 'message.new')), 0,
  'no event tells her either');

-- A block does not stop a report, either way, and refusing would reveal it.
select tests.act_as(:'cleo_id');
select public.block_member(:'ana_id');
select tests.act_as(:'ana_id');
select lives_ok(format($$ select public.report_member(%L, 'unangemessen') $$, :'cleo_id'),
  'Ana can report Cleo, who blocked her');
select tests.act_as(:'bea_id');
select public.block_member(:'ana_id');
select lives_ok(format($$ select public.report_member(%L, 'fake', null, %L) $$, :'ana_id', :'ab_conv'),
  'and Bea, who just blocked Ana, can report her with their conversation');

-- ------------------------------------------------------------- the admin

select tests.act_as(:'olga_id');
select is((select count(*)::int from public.reports where reporter_id = :'ana_id'), 3,
  'the admin reads the table');
select is(
  (select row(reason, note, conversation_id, reporter_name, reported_name)::text
     from public.admin_reports() where reporter_id = :'ana_id' and reported_id = :'bea_id'),
  row('belaestigung', 'Sie hört nicht auf.', :'ab_conv'::uuid, 'Ana', 'Bea')::text,
  'and the queue: reason, the note trimmed, the conversation, both names');
select is((select note from public.admin_reports() where reporter_id = :'ana_id' and reported_id = :'cleo_id'
             and reason = 'spam'), null, 'a blank note is no note');
reset role;
update public.reports set resolved_at = now() where reporter_id = :'ana_id' and reason = 'spam';
select tests.act_as(:'olga_id');
select ok(not exists (select 1 from public.admin_reports() where reporter_id = :'ana_id' and reason = 'spam'),
  'a resolved report leaves the open queue');
select ok(exists (select 1 from public.admin_reports(true) where reporter_id = :'ana_id' and reason = 'spam'),
  'and is there when asked for resolved ones too');
select ok(not has_table_privilege('authenticated', 'public.reports', 'update'),
  'nobody resolves through the table yet (M5 brings its function)');

-- ---------------------------------------------------------- five a day

select tests.act_as(:'rita_id');
select public.report_member(:'ana_id', 'spam');
select public.report_member(:'bea_id', 'spam');
select public.report_member(:'cleo_id', 'spam');
select public.report_member(:'ana_id', 'sonstiges');
select lives_ok(format($$ select public.report_member(%L, 'fake') $$, :'bea_id'), 'five reports in a day');
select throws_ok(format($$ select public.report_member(%L, 'fake') $$, :'cleo_id'),
  '23514', 'report_rate_limited', 'a sixth is refused');
reset role;
update public.reports set created_at = now() - interval '25 hours' where reporter_id = :'rita_id' and reason = 'spam';
select tests.act_as(:'rita_id');
select lives_ok(format($$ select public.report_member(%L, 'fake') $$, :'cleo_id'),
  'once some are older than a day, she may report again');

-- ----------------------------------------------------- after an account goes

reset role;
delete from auth.users where id = :'ana_id';
select tests.act_as(:'olga_id');
select ok(exists (select 1 from public.admin_reports() where reporter_id is null and reported_id = :'cleo_id'),
  'a report by a member who deleted her account stays, from nobody');
select ok(not exists (select 1 from public.admin_reports() where reported_id = :'ana_id'),
  'reports about her go with her');

select * from finish();
rollback;
