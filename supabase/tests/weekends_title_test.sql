-- A weekend has a number OR a title of its own (20270405120000_weekend_title.sql, owner 2026-10-14):
--   supabase test db
--
-- Every weekend used to be a Volume („Volume 3“, owner's round r5); the London weekend is none, so a
-- weekend now has a number or a title of its own: public.weekend_name() is the one rule for how it
-- reads, public.weekend_code_base() the one for the invite code it suggests, and a member sees a
-- weekend with a title exactly like a Volume. The older shapes keep working: a blank title is no
-- title, a row with a title AND a number is not refused (the number names it), and a weekend without
-- either still takes the next free number.
begin;
select plan(53);

create schema if not exists tests;

insert into public.invite_codes (code, label, max_uses) values ('VTITLE', 'weekend title tests', 12);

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

select tests.signup('vtina@example.com', '{"name":"Nina","invite_code":"VTITLE"}'::jsonb) as admin_id \gset
update public.accounts set role = 'admin' where id = :'admin_id';

-- ------------------------------------------------------------------ how a weekend reads

select is(public.weekend_name(null, 9403), 'Volume 9403', 'a number reads „Volume N“');
select is(public.weekend_name('Weekend London', null), 'Weekend London', 'a title reads as itself');
select is(public.weekend_name('  Weekend London  ', null), 'Weekend London', 'trimmed');
select is(public.weekend_name(null, null), null, 'neither: nothing (a stored row always has one)');

-- ------------------------------------------------------------------ the suggested invite code

select is(public.weekend_code_base(null, 9403), 'VOLUME9403', 'a Volume suggests VOLUME<n>');
select is(public.weekend_code_base('Weekend London', null), 'WEEKENDLONDON',
  'a title suggests itself, upper-cased and without the blank');
select is(public.weekend_code_base('Wälder & Seen', null), 'WAELDERSEEN',
  'umlauts are transliterated (ä → AE), everything else that is not A–Z or 0–9 dropped');
select is(public.weekend_code_base('grüße', null), 'GRUESSE', 'ß becomes SS');
select is(public.weekend_code_base('Es', null), 'WEEKEND',
  'too short to read as a code: it falls back to WEEKEND');
select is(public.weekend_code_base('Rom', null), 'WEEKEND',
  'and at four characters (a code is 4–32): three left are still no code');
select is(public.weekend_code_base('Bonn', null), 'BONN', 'four characters are a code');
select is(public.weekend_code_base(repeat('Sommer', 8), null), left(repeat('SOMMER', 8), 27),
  'a long title is cut to 27 characters, so „-2“ still fits');
select is(public.weekend_code_base('Weekend London', 9403), 'VOLUME9403',
  'a number wins over a title that is there too');

-- ------------------------------------------------------------------ the shapes the database accepts

-- A row that carries a title AND a number (main's seed): the number names it, as it always has. The other
-- files' fixtures write Volumes of their own, so the numbers here come from the table's own maximum.
select coalesce(max(volume), 0) as base from public.weekends \gset
insert into public.weekends (id, title, starts_on, ends_on, location, volume)
  values ('ac000000-0000-4000-8000-000000000001', 'Probe Weekend', '2031-01-01', '2031-01-02', 'Eifel', :base + 1);
select is((select row(title, volume)::text from public.weekends where id = 'ac000000-0000-4000-8000-000000000001'),
  row('Volume ' || (:base + 1), :base + 1)::text,
  'a title beside a number: the number names it and derives „Volume N“');

-- A blank title (main's tests/support/stack.ts) is no title at all.
insert into public.weekends (id, title, starts_on, ends_on, location)
  values ('ac000000-0000-4000-8000-000000000002', '', '2031-02-01', '2031-02-02', 'Harz');
select is((select volume from public.weekends where id = 'ac000000-0000-4000-8000-000000000002'), :base + 2,
  'a blank title and no number: the next free number');
select is((select title from public.weekends where id = 'ac000000-0000-4000-8000-000000000002'), 'Volume ' || (:base + 2),
  'and the derived title');

-- Neither: a Volume, exactly as before this round.
select coalesce(max(volume), 0) as top from public.weekends \gset
insert into public.weekends (id, starts_on, ends_on, location)
  values ('ac000000-0000-4000-8000-000000000003', '2031-03-01', '2031-03-02', 'Rhön');
select is((select row(title, volume)::text from public.weekends where id = 'ac000000-0000-4000-8000-000000000003'),
  row('Volume ' || (:top + 1), :top + 1)::text, 'neither: a Volume of the next free number');

-- A title of its own: no number, the title as typed.
insert into public.weekends (id, title, starts_on, ends_on, location)
  values ('ac000000-0000-4000-8000-000000000004', '  Weekend London  ', '2031-04-01', '2031-04-02', 'London');
select is((select row(title, volume)::text from public.weekends where id = 'ac000000-0000-4000-8000-000000000004'),
  row('Weekend London', null)::text, 'a title alone: trimmed, and no number');

-- The column's own rules.
select throws_ok(
  $$ insert into public.weekends (starts_on, ends_on, location, volume)
     values ('2031-01-01', '2031-01-02', 'Eifel', 0) $$,
  '23514', null, 'a number is 1 or more');
select throws_ok(
  $$ insert into public.weekends (title, starts_on, ends_on, location)
     values ('X', '2031-01-01', '2031-01-02', 'Eifel') $$,
  '23514', null, 'a title of one character is refused');
select throws_ok(
  format($$ insert into public.weekends (title, starts_on, ends_on, location)
            values (%L, '2031-01-01', '2031-01-02', 'Eifel') $$, repeat('a', 81)),
  '23514', null, 'and one of 81 characters');
select lives_ok(
  format($$ insert into public.weekends (id, title, starts_on, ends_on, location)
            values ('ac000000-0000-4000-8000-000000000005', %L, '2031-01-01', '2031-01-02', 'Eifel') $$,
         repeat('a', 80)),
  '80 characters are still fine for the column');

-- A number that is cleared without a title of its own keeps the number, and a name cannot be lost.
select lives_ok(
  $$ update public.weekends set volume = null where id = 'ac000000-0000-4000-8000-000000000001' $$,
  'clearing a number without giving a title is not a way to lose the name');
select is((select row(title, volume)::text from public.weekends where id = 'ac000000-0000-4000-8000-000000000001'),
  row('Volume ' || (:base + 1), :base + 1)::text, 'the weekend keeps its number and its derived title');
select lives_ok(
  $$ update public.weekends set title = null where id = 'ac000000-0000-4000-8000-000000000004' $$,
  'clearing the title of a weekend without a number is not a way out either');
select is((select row(title, volume)::text from public.weekends where id = 'ac000000-0000-4000-8000-000000000004'),
  row('Volume ' || (:top + 2), :top + 2)::text, 'it takes the next free number and its derived title');
select is((select count(*)::int from public.weekends where title is null), 0,
  'no row is left without a name (weekends_volume_or_title)');
select is((select count(*)::int from public.weekends
            where volume is null and title like 'Volume %'), 0,
  'and none of them reads like a Volume without being one');

-- ------------------------------------------------------------------ as the Orga

select set_config('request.jwt.claims',
  json_build_object('sub', :'admin_id', 'role', 'authenticated')::text, true);
set local role authenticated;

select public.admin_save_weekend(null, '2030-03-01', '2030-03-03', 'London', true, null, 'Weekend London')
  as london \gset
select is((select row(volume, title)::text from public.admin_weekends() where id = :'london'),
  row(null, 'Weekend London')::text,
  'the Orga makes a weekend with a title: no number, the title as typed');
select is((select state from public.admin_weekends() where id = :'london'), 'upcoming', 'it is upcoming');
select is((select public.weekend_name(title, volume) from public.admin_weekends() where id = :'london'),
  'Weekend London', 'and it reads as its title');

select public.admin_save_weekend(null, '2030-04-01', '2030-04-03', 'Spreewald', true) as made \gset
select coalesce(max(volume), 0) as top2 from public.weekends \gset
select is((select row(volume, title)::text from public.admin_weekends() where id = :'made'),
  row(:top2, 'Volume ' || :top2)::text,
  'the Orga makes a weekend without either: it is „Volume N“ of the next free number');

select throws_ok(
  $$ select public.admin_save_weekend(null, '2030-03-01', '2030-03-03', 'Harz', true, 9405, 'Beides') $$,
  '23514', 'admin_weekend_volume_or_title', 'the form refuses a number and a title at once');
select throws_ok(
  $$ select public.admin_save_weekend(null, '2030-03-01', '2030-03-03', 'Harz', true, null, 'X') $$,
  '23514', 'admin_weekend_title_invalid', 'a title that is too short is refused');
select throws_ok(
  format($$ select public.admin_save_weekend(null, '2030-03-01', '2030-03-03', 'Harz', true, null, %L) $$,
         repeat('a', 41)),
  '23514', 'admin_weekend_title_invalid', 'and one over the form''s 40 characters');

select public.admin_save_weekend(:'london', '2030-03-01', '2030-03-03', 'London', true, null, 'London im Herbst');
select is((select row(volume, title)::text from public.admin_weekends() where id = :'london'),
  row(null, 'London im Herbst')::text, 'the Orga can rename a weekend with a title');
select is((select target_label from public.admin_log_entries(50)
             where action = 'weekend_updated' and target_id = :'london'::uuid),
  'London im Herbst', 'the Protokoll names it as it reads');
select is((select detail ->> 'title' from public.admin_log_entries(50)
             where action = 'weekend_updated' and target_id = :'london'::uuid),
  'London im Herbst', 'and keeps the title she typed');

select public.admin_save_weekend(:'london', '2030-03-01', '2030-03-03', 'London', true, :top2 + 1, null);
select is((select row(volume, title)::text from public.admin_weekends() where id = :'london'),
  row(:top2 + 1, 'Volume ' || (:top2 + 1))::text,
  'a weekend with a title becomes a Volume: it takes the number and the derived title');
select public.admin_save_weekend(:'london', '2030-03-01', '2030-03-03', 'London', true, null, 'Weekend London');
select is((select row(volume, title)::text from public.admin_weekends() where id = :'london'),
  row(null, 'Weekend London')::text, 'and back again: the number goes, the title comes');

select throws_ok(
  format($$ select public.admin_save_weekend(%L, '2030-03-01', '2030-03-03', 'Harz', true, %s, null) $$,
         :'london', :top2),
  '23505', 'admin_weekend_volume_taken', 'a number another weekend holds is still refused');

-- Retiring a weekend with a title keeps it: only its place in the wizard goes.
select public.admin_save_weekend(:'london', '2030-03-01', '2030-03-03', 'London', false, null, 'Weekend London');
select is((select row(volume, title, state)::text from public.admin_weekends() where id = :'london'),
  row(null, 'Weekend London', 'retired')::text, 'a retired weekend with a title keeps its title');
select public.admin_save_weekend(:'london', '2030-03-01', '2030-03-03', 'London', true, null, 'Weekend London');

-- ------------------------------------------------------------------ the default invite code

select code as c1 from public.admin_create_invite(null, 5, null, :'london') \gset
select is(:'c1'::text, 'WEEKENDLONDON', 'a weekend''s default code comes from its title');
select code as c2 from public.admin_create_invite(null, 5, null, :'london') \gset
select is(:'c2'::text, 'WEEKENDLONDON-2', 'taken, it gets a suffix');
select is((select label from public.admin_invites() where code = :'c1'), 'Weekend London',
  'its label is how the weekend reads');
select is((select weekend_title from public.admin_invites() where code = :'c1'), 'Weekend London',
  'and the invite list names it so');
select id as i1 from public.admin_invites() where code = :'c1' \gset
select is(public.admin_invite(:'i1') ->> 'weekend_title', 'Weekend London', 'one invite too');
select is((select code from public.admin_create_invite(null, 5, null, :'made')),
  'VOLUME' || :top2, 'a Volume still suggests VOLUME<n>');

reset role;

-- ------------------------------------------------------------------ what a member sees

select tests.signup('vtbea@example.com', '{"name":"Bea","invite_code":"VTITLE"}'::jsonb) as bea_id \gset
insert into public.profile_weekends (profile_id, weekend_id) values (:'bea_id', :'london');

select set_config('request.jwt.claims',
  json_build_object('sub', :'bea_id', 'role', 'authenticated')::text, true);
set local role authenticated;

select is((select count(*)::int from public.weekends where id = :'london' and is_active), 1,
  'a member reads a weekend with a title like any other (weekends_select_active)');
select is((select public.weekend_name(title, volume) from public.weekends where id = :'london'),
  'Weekend London', 'and it reads as its title for her too');
select is((select weekend_volumes from public.member_profile(:'bea_id')), '{}'::integer[],
  'it is no Volume: her volumes stay empty');
select is((select weekends from public.member_profile(:'bea_id')),
  jsonb_build_array(jsonb_build_object('id', :'london'::uuid, 'title', 'Weekend London', 'volume', null,
                                       'starts_on', date '2030-03-01')),
  'and the sheet gets the weekend itself, with its title and without a number');
select is((select jsonb_build_object('name', e ->> 'name', 'title', e ->> 'title', 'volume', e -> 'volume')
             from jsonb_array_elements(public.export_my_data() -> 'weekends') e
            where e ->> 'name' = 'Weekend London'),
  '{"name": "Weekend London", "title": "Weekend London", "volume": null}'::jsonb,
  'her own export carries the name, the title and no number');

reset role;
select set_config('request.jwt.claims', '', true);

select * from finish();
rollback;
