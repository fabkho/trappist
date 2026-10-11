-- The profile gate, as the database enforces it (spec 4.1 U5; #5):
--   supabase test db
--
-- A member whose profile is not complete reads only her own profile, books and
-- weekend links. A complete member reads complete members, and nobody reads an
-- incomplete one but its owner. Admins read everything. Counts are always of
-- named rows, never of the table: other data may be sitting in the database.

begin;
select plan(24);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('GATE', 'gate tests', 10);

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

-- Everything the wizard asks for, written as the owner. Completing is left to
-- the caller: through complete_profile() as the member, or stamped here.
create or replace function tests.fill(p_id uuid)
returns void language sql as $$
  update public.profiles
    set birth_date = '1988-06-15', city = 'Hamburg', lat = 53.5511, lng = 9.9937, genres = array['romance']
    where id = p_id;
  insert into public.profile_weekends (profile_id, weekend_id)
    values (p_id, 'bbbbbbbb-0000-4000-8000-000000000001');
  insert into public.books (profile_id, kind, position, title)
    values (p_id, 'top', 1, 'Lieblingsbuch'), (p_id, 'top', 2, 'Zweites Lieblingsbuch'), (p_id, 'top', 3, 'Drittes Lieblingsbuch');
$$;

insert into public.weekends (id, title, starts_on, ends_on, location)
  values ('bbbbbbbb-0000-4000-8000-000000000001', 'Torwochenende', '2026-05-01', '2026-05-03', 'Eifel');

select tests.signup('ana@example.com',  '{"name":"Ana","invite_code":"GATE"}'::jsonb)  as ana_id \gset
select tests.signup('bea@example.com',  '{"name":"Bea","invite_code":"GATE"}'::jsonb)  as bea_id \gset
select tests.signup('cleo@example.com', '{"name":"Cleo","invite_code":"GATE"}'::jsonb) as cleo_id \gset
select tests.signup('nina@example.com', '{"name":"Nina","invite_code":"GATE"}'::jsonb) as nina_id \gset

select tests.fill(:'ana_id');
select tests.fill(:'bea_id');
select tests.fill(:'cleo_id');
update public.profiles set completed_at = now() where id in (:'ana_id', :'bea_id');
-- Cleo has everything but has not finished the wizard yet. Nina is the
-- organizer and has not filled in anything.
update public.accounts set role = 'admin' where id = :'nina_id';

-- ---------------------------------------------- an incomplete member looking

select tests.act_as(:'cleo_id');

select is((select count(*)::int from public.profiles where id = auth.uid()), 1,
  'a member who is not finished reads her own profile');
select is((select count(*)::int from public.books where profile_id = auth.uid()), 3,
  'and her own books');
select is((select count(*)::int from public.profile_weekends where profile_id = auth.uid()), 1,
  'and her own weekends');
select is((select count(*)::int from public.profiles where id in (:'ana_id', :'bea_id')), 0,
  'but nobody else''s profile, complete or not');
select is((select count(*)::int from public.books where profile_id in (:'ana_id', :'bea_id')), 0,
  'nor their books');
select is((select count(*)::int from public.profile_weekends where profile_id in (:'ana_id', :'bea_id')), 0,
  'nor their weekends');
select is((select count(*)::int from public.profiles where id <> auth.uid()), 0,
  'nobody at all, in fact');

-- ------------------------------------------------- a complete member looking

reset role;
select tests.act_as(:'ana_id');

select is((select count(*)::int from public.profiles where id = :'bea_id'), 1,
  'a complete member reads another complete member');
select is((select count(*)::int from public.books where profile_id = :'bea_id'), 3,
  'with her books');
select is((select count(*)::int from public.profile_weekends where profile_id = :'bea_id'), 1,
  'and her weekends');
select is((select count(*)::int from public.profiles where id = :'cleo_id'), 0,
  'but not a member who has not finished');
select is((select count(*)::int from public.books where profile_id = :'cleo_id'), 0,
  'nor her books');
select is((select count(*)::int from public.profile_weekends where profile_id = :'cleo_id'), 0,
  'nor her weekends');
select is((select count(*)::int from public.profiles where id = :'nina_id'), 0,
  'and not the organizer either, while her own profile is not complete');
select is((select count(*)::int from public.profiles where completed_at is null and id <> auth.uid()), 0,
  'no incomplete profile is visible to her, whoever it belongs to');

-- ------------------------------------------------------- finishing opens up

reset role;
select tests.act_as(:'cleo_id');
select isnt(public.complete_profile(), null, 'Cleo finishes her profile');
select is((select count(*)::int from public.profiles where id in (:'ana_id', :'bea_id')), 2,
  'and now reads the complete members');
select is((select count(*)::int from public.books where profile_id = :'ana_id'), 3,
  'with their books');

reset role;
select tests.act_as(:'ana_id');
select is((select count(*)::int from public.profiles where id = :'cleo_id'), 1,
  'and they read her, without anybody doing anything else');
select is((select count(*)::int from public.profile_weekends where profile_id = :'cleo_id'), 1,
  'weekends included');

-- ------------------------------------------------------------------- the admin

reset role;
-- A fresh incomplete member, so there is somebody the gate hides from everyone.
select tests.signup('dora@example.com', '{"name":"Dora","invite_code":"GATE"}'::jsonb) as dora_id \gset
insert into public.books (profile_id, kind, position, title) values (:'dora_id', 'top', 1, 'Entwurf');
insert into public.profile_weekends (profile_id, weekend_id)
  values (:'dora_id', 'bbbbbbbb-0000-4000-8000-000000000001');

select tests.act_as(:'nina_id');
select is((select count(*)::int from public.profiles where id in (:'ana_id', :'dora_id')), 2,
  'an admin reads every profile, complete or not, without finishing her own');
select is((select count(*)::int from public.books where profile_id = :'dora_id'), 1,
  'and every member''s books');
select is((select count(*)::int from public.profile_weekends where profile_id = :'dora_id'), 1,
  'and every member''s weekends');

-- accounts is not part of the gate: owner and admins, as before.
reset role;
select tests.act_as(:'ana_id');
select is((select count(*)::int from public.accounts where id = :'bea_id'), 0,
  'a complete member still reads no other account');

reset role;
select * from finish();
rollback;
