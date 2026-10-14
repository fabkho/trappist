-- Volumes: every weekend has a number the members know it by, or a title of its own
-- (20270309120000_weekends_volume.sql, 20270402120000_weekend_title.sql):
--   supabase test db
begin;
select plan(15);

create schema if not exists tests;

insert into public.invite_codes (code, label, max_uses) values ('VOLS', 'volume tests', 10);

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

select tests.signup('vnina@example.com', '{"name":"Nina","invite_code":"VOLS"}'::jsonb) as admin_id \gset
update public.accounts set role = 'admin' where id = :'admin_id';

-- ------------------------------------------------------------ the column

select is((select is_nullable from information_schema.columns
            where table_schema = 'public' and table_name = 'weekends' and column_name = 'volume'),
  'YES', 'a weekend has a number or a title of its own: the column is nullable');
select throws_ok(
  $$ insert into public.weekends (starts_on, ends_on, location, volume)
     values ('2030-01-01', '2030-01-02', 'Eifel', 0) $$,
  '23514', null, 'a volume is 1 or more');

-- A weekend without a number gets the next free one: the highest so far + 1.
select coalesce(max(volume), 0) as top from public.weekends \gset
insert into public.weekends (id, starts_on, ends_on, location)
  values ('ab000000-0000-4000-8000-000000000001', '2030-01-01', '2030-01-02', 'Eifel');
select is((select volume from public.weekends where id = 'ab000000-0000-4000-8000-000000000001'),
  :top + 1, 'a new weekend takes the next free volume');
insert into public.weekends (id, starts_on, ends_on, location)
  values ('ab000000-0000-4000-8000-000000000002', '2029-01-01', '2029-01-02', 'Harz');
select is((select volume from public.weekends where id = 'ab000000-0000-4000-8000-000000000002'),
  :top + 2, 'even when it is earlier than the one before: the number follows the order they are added');
select throws_ok(
  format($$ insert into public.weekends (starts_on, ends_on, location, volume)
           values ('2030-02-01', '2030-02-02', 'Eifel', %s) $$, :top + 1),
  '23505', null, 'two weekends cannot share a volume');

-- ------------------------------------------------------------ as the Orga

select set_config('request.jwt.claims',
  json_build_object('sub', :'admin_id', 'role', 'authenticated')::text, true);
set local role authenticated;

select public.admin_save_weekend(null, '2030-03-01', '2030-03-03', 'Spreewald', true)
  as made \gset
select is((select volume from public.admin_weekends() where id = :'made'), :top + 3,
  'a weekend made by the Orga takes the next volume too, and admin_weekends() returns it');

select public.admin_save_weekend(null, '2030-04-01', '2030-04-03', 'Rügen', true, :top + 50)
  as chosen \gset
select is((select volume from public.admin_weekends() where id = :'chosen'), :top + 50,
  'she can choose the number of a new weekend');
select lives_ok(
  format($$ select public.admin_save_weekend(%L, '2030-04-01', '2030-04-03', 'Rügen', true, %s) $$,
         :'chosen', :top + 60),
  'she can change the number of a weekend');
select is((select volume from public.admin_weekends() where id = :'chosen'), :top + 60, 'and it is changed');

select lives_ok(
  format($$ select public.admin_save_weekend(%L, '2030-04-01', '2030-04-04', 'Rügen', true, %s) $$,
         :'chosen', :top + 60),
  'saving a weekend with its own number is no clash');

select throws_ok(
  format($$ select public.admin_save_weekend(%L, '2030-04-01', '2030-04-03', 'Rügen', true, %s) $$,
         :'chosen', :top + 1),
  '23505', 'admin_weekend_volume_taken', 'a number that another weekend has is refused with a clear key');
select throws_ok(
  format($$ select public.admin_save_weekend(null, '2030-05-01', '2030-05-03', 'Harz', true, %s) $$, :top + 1),
  '23505', 'admin_weekend_volume_taken', 'also for a new weekend');
select throws_ok(
  $$ select public.admin_save_weekend(null, '2030-05-01', '2030-05-03', 'Harz', true, 0) $$,
  '23514', 'admin_weekend_volume_invalid', 'a volume is 1 or more');

select public.admin_save_weekend(:'chosen', '2030-04-01', '2030-04-03', 'Rügen', false);
select is((select volume from public.admin_weekends() where id = :'chosen'), :top + 60,
  'retiring without a number keeps the volume');

reset role;
select is((select detail ->> 'volume' from public.admin_log where action = 'weekend_created' and target_id = :'made'::uuid),
  (:top + 3)::text, 'the Protokoll says which volume it got');

select * from finish();
rollback;
