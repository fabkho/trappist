-- The weekends catalogue at the database boundary:
--   supabase test db
--
-- What matters here is not that the policies exist but that a real member role
-- can reach the rows it should and bounces off the rest, so every assertion
-- below runs under `set local role authenticated` with a jwt claim set.

begin;
select plan(16);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('WKND', 'weekend tests', 10);

create or replace function tests.signup(p_email text, p_meta jsonb)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          p_email, p_meta, now(), now());
  return v_id;
end;
$$;

-- Becoming a member is the same code path the app uses; becoming an admin is
-- not, so the escalation guard is lifted for the one statement that seeds one.
select tests.signup('nina@example.com', '{"name":"Nina","invite_code":"WKND"}'::jsonb) as admin_id \gset
select tests.signup('rosa@example.com', '{"name":"Rosa","invite_code":"WKND"}'::jsonb) as rosa_id \gset
select tests.signup('mira@example.com', '{"name":"Mira","invite_code":"WKND"}'::jsonb) as mira_id \gset

alter table public.profiles disable trigger profiles_forbid_role_escalation;
update public.profiles set role = 'admin' where id = :'admin_id';
alter table public.profiles enable trigger profiles_forbid_role_escalation;

insert into public.weekends (id, title, starts_on, ends_on, location, is_active) values
  ('11111111-1111-1111-1111-111111111111', 'Testwochenende Aktiv',   '2026-05-01', '2026-05-03', 'Eifel',  true),
  ('22222222-2222-2222-2222-222222222222', 'Testwochenende Retired', '2026-07-01', '2026-07-03', 'Harz',   false);

insert into public.profile_weekends (profile_id, weekend_id)
  values (:'mira_id', '11111111-1111-1111-1111-111111111111');

-- ------------------------------------------------------------- table contract

select throws_ok(
  $$ insert into public.weekends (title, starts_on, ends_on, location)
     values ('Rückwärts', '2026-05-03', '2026-05-01', 'Eifel') $$,
  '23514', null, 'a weekend cannot end before it starts');

select throws_ok(
  $$ insert into public.profile_weekends (profile_id, weekend_id)
     select profile_id, weekend_id from public.profile_weekends limit 1 $$,
  '23505', null, 'a member cannot be attached to the same weekend twice');

-- ------------------------------------------------------------- as a member

select set_config('request.jwt.claims',
  json_build_object('sub', :'rosa_id', 'role', 'authenticated')::text, true);
set local role authenticated;

select is((select count(*)::int from public.weekends
           where id = '11111111-1111-1111-1111-111111111111'),
  1, 'a member can read an active weekend');

select is((select count(*)::int from public.weekends
           where id = '22222222-2222-2222-2222-222222222222'),
  0, 'a retired weekend is invisible to a member');

select throws_ok(
  $$ insert into public.weekends (title, starts_on, ends_on, location)
     values ('Selbst erfunden', '2026-08-01', '2026-08-03', 'Nirgendwo') $$,
  '42501', null, 'a member cannot create a weekend');

-- No policy grants a member update or delete, so these are not errors: they
-- simply match nothing. The assertion is therefore that the row survives.
update public.weekends set title = 'Gekapert' where id = '11111111-1111-1111-1111-111111111111';
delete from public.weekends where id = '11111111-1111-1111-1111-111111111111';

select is((select title from public.weekends where id = '11111111-1111-1111-1111-111111111111'),
  'Testwochenende Aktiv', 'a member can neither rename nor delete a weekend');

select lives_ok(
  $$ insert into public.profile_weekends (profile_id, weekend_id)
     values (auth.uid(), '11111111-1111-1111-1111-111111111111') $$,
  'a member can attach themselves to an active weekend');

select is((select count(*)::int from public.profile_weekends
           where profile_id = auth.uid()), 1,
  'the attachment is readable back by its owner');

select ok((select count(*) from public.profile_weekends where profile_id <> auth.uid()) >= 1,
  'a member sees which weekends other members attended');

select throws_ok(
  $$ insert into public.profile_weekends (profile_id, weekend_id)
     values (auth.uid(), '22222222-2222-2222-2222-222222222222') $$,
  '42501', null, 'a member cannot attach themselves to a retired weekend');

select throws_ok(
  format($$ insert into public.profile_weekends (profile_id, weekend_id)
            values (%L, '11111111-1111-1111-1111-111111111111') $$, :'admin_id'),
  '42501', null, 'a member cannot sign somebody else up for a weekend');

delete from public.profile_weekends where profile_id = :'mira_id';
select is((select count(*)::int from public.profile_weekends where profile_id = :'mira_id'), 1,
  'a member cannot detach somebody else');

delete from public.profile_weekends where profile_id = auth.uid();
select is((select count(*)::int from public.profile_weekends where profile_id = auth.uid()), 0,
  'a member can detach themselves again');

-- ------------------------------------------------------------- as the admin

reset role;
select set_config('request.jwt.claims',
  json_build_object('sub', :'admin_id', 'role', 'authenticated')::text, true);
set local role authenticated;

select lives_ok(
  $$ insert into public.weekends (title, starts_on, ends_on, location)
     values ('Neues Wochenende', '2027-02-05', '2027-02-07', 'Spreewald') $$,
  'an admin can create a weekend');

update public.weekends set is_active = false where id = '11111111-1111-1111-1111-111111111111';
select is((select is_active from public.weekends where id = '11111111-1111-1111-1111-111111111111'),
  false, 'an admin can retire a weekend');

select is((select count(*)::int from public.weekends
           where id = '22222222-2222-2222-2222-222222222222'),
  1, 'an admin still sees retired weekends');

reset role;
select * from finish();
rollback;
