-- admin_delete_weekend / admin_weekend_delete_impact (20270322120000_admin_delete_weekend.sql):
--   supabase test db
begin;
select plan(17);

insert into public.invite_codes (code, label, max_uses) values ('DELW', 'delete weekend tests', 10);

create or replace function pg_temp.signup(p_email text, p_meta jsonb)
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

select pg_temp.signup('delnina@example.com', '{"name":"Nina","invite_code":"DELW"}'::jsonb) as admin_id \gset
select pg_temp.signup('delida@example.com', '{"name":"Ida","invite_code":"DELW"}'::jsonb) as ida_id \gset
update public.accounts set role = 'admin' where id = :'admin_id';

insert into public.weekends (id, title, starts_on, ends_on, location, volume, is_active) values
  ('ad000000-0000-4000-8000-000000000001', '', '2030-01-01', '2030-01-02', 'Eifel', 9601, false),
  ('ad000000-0000-4000-8000-000000000002', '', '2030-02-01', '2030-02-02', 'Harz', 9602, true);
insert into public.profile_weekends (profile_id, weekend_id)
  values (:'ida_id', 'ad000000-0000-4000-8000-000000000001');
insert into public.invite_codes (id, code, label, max_uses, weekend_id) values
  ('ad000000-0000-4000-8000-0000000000c1', 'DELW-A', 'a', 5, 'ad000000-0000-4000-8000-000000000001'),
  ('ad000000-0000-4000-8000-0000000000c2', 'DELW-B', 'b', 5, 'ad000000-0000-4000-8000-000000000001'),
  ('ad000000-0000-4000-8000-0000000000c3', 'DELW-C', 'c', 5, 'ad000000-0000-4000-8000-000000000002');
insert into public.invite_redemptions (invite_code_id, account_id, weekend_id)
  values ('ad000000-0000-4000-8000-0000000000c1', :'ida_id', 'ad000000-0000-4000-8000-000000000001');

-- ------------------------------------------------------------ not the Orga

select set_config('request.jwt.claims',
  json_build_object('sub', :'ida_id', 'role', 'authenticated')::text, true);
set local role authenticated;
select throws_ok($$ select public.admin_delete_weekend('ad000000-0000-4000-8000-000000000001') $$,
  '42501', 'admin_only', 'a member cannot delete a weekend');
select throws_ok($$ select * from public.admin_weekend_delete_impact('ad000000-0000-4000-8000-000000000001') $$,
  '42501', 'admin_only', 'nor ask what it would take');
reset role;
select is((select count(*)::int from public.weekends where id = 'ad000000-0000-4000-8000-000000000001'), 1,
  'the weekend is still there');

-- ------------------------------------------------------------ the Orga

select set_config('request.jwt.claims',
  json_build_object('sub', :'admin_id', 'role', 'authenticated')::text, true);
set local role authenticated;

select is((select (i.volume, i.invite_codes, i.members, i.is_active)::text
             from public.admin_weekend_delete_impact('ad000000-0000-4000-8000-000000000001') i),
  '(9601,2,1,f)', 'the impact: volume, 2 codes, 1 member, retired');

select throws_ok($$ select public.admin_delete_weekend('ad000000-0000-4000-8000-000000000002') $$,
  '23514', 'admin_weekend_active', 'an active weekend is refused');
select throws_ok($$ select public.admin_delete_weekend(gen_random_uuid()) $$,
  'P0002', 'admin_weekend_unavailable', 'an unknown one too');

select lives_ok($$ select public.admin_delete_weekend('ad000000-0000-4000-8000-000000000001') $$,
  'a retired weekend can be deleted');
reset role;

select is((select count(*)::int from public.weekends where id = 'ad000000-0000-4000-8000-000000000001'), 0,
  'the row is gone');
select is((select count(*)::int from public.profile_weekends where weekend_id = 'ad000000-0000-4000-8000-000000000001'), 0,
  'the members'' links are gone');
select is((select count(*)::int from public.invite_codes where code in ('DELW-A', 'DELW-B')), 0,
  'its invite codes are gone');
select is((select count(*)::int from public.invite_codes where code = 'DELW-C'), 1,
  'another weekend''s code stays');
select is((select count(*)::int from public.invite_redemptions where invite_code_id = 'ad000000-0000-4000-8000-0000000000c1'), 0,
  'redemptions of the deleted codes go with them');
select is((select count(*)::int from public.accounts where id = :'ida_id'), 1, 'her account is untouched');
select is((select (detail ->> 'volume') || '/' || (detail ->> 'invite_codes') || '/' || (detail ->> 'members')
             from public.admin_log where action = 'weekend_deleted' and target_id = 'ad000000-0000-4000-8000-000000000001'),
  '9601/2/1', 'the Protokoll keeps a snapshot');
select is((select target_label from public.admin_log where action = 'weekend_deleted'
            and target_id = 'ad000000-0000-4000-8000-000000000001'), 'Volume 9601', 'labelled by its Volume');

-- ------------------------------------------------------------ the number is free again

select set_config('request.jwt.claims',
  json_build_object('sub', :'admin_id', 'role', 'authenticated')::text, true);
set local role authenticated;
select lives_ok($$ select public.admin_save_weekend(null, '2030-05-01', '2030-05-03', 'Spreewald', true, 9601) $$,
  'Volume 9601 can be created again');
reset role;
select is((select count(*)::int from public.weekends where volume = 9601), 1, 'exactly one holds it');

select * from finish();
rollback;
