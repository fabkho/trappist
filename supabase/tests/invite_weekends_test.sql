-- Weekends come from invite codes, not from the member (spec 4.1, 4.2, 4.6):
--   supabase test db
--
-- A weekend's code links whoever signs up with it to that weekend, when the
-- address is proved and the code is paid for; a code without a weekend (the
-- Orga's) links nothing and the profile still completes. A member adds another
-- weekend by redeeming its code (redeem_invite), refused for every kind of bad
-- code. She cannot write her links herself; the Orga adds and removes them,
-- and the Protokoll says so. The host is unchanged.

begin;
select plan(55);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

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

-- Everything a profile needs, no weekend.
create or replace function tests.fill(p_id uuid)
returns void language plpgsql as $$
begin
  update public.profiles
     set name = coalesce(name, 'Gast'), birth_date = '1985-04-02', city = 'Kassel', lat = 51.31, lng = 9.48,
         genres = array['lyrik']
   where id = p_id;
  insert into public.books (profile_id, kind, position, title) values (p_id, 'top', 1, 'Emma'), (p_id, 'top', 2, 'Persuasion'), (p_id, 'top', 3, 'Mansfield Park');
end;
$$;

-- Asked from inside a member's role too, so it looks past her policies.
create or replace function tests.weekends_of(p_id uuid)
returns text[] language sql security definer set search_path = public, pg_catalog as $$
  select coalesce(array_agg(w.title order by w.title), '{}')
    from public.profile_weekends pw join public.weekends w on w.id = pw.weekend_id
   where pw.profile_id = p_id;
$$;

grant usage on schema tests to authenticated;
grant execute on function tests.weekends_of(uuid) to authenticated;

-- A weekend's title is derived („Volume N“): these carry high numbers of their own, so the labels are known.
insert into public.weekends (id, title, starts_on, ends_on, location, is_active, volume) values
  ('7e7e7e7e-0000-4000-8000-000000000001', '', '2025-06-13', '2025-06-15', 'Eifel', true, 9001),
  ('7e7e7e7e-0000-4000-8000-000000000002', '', '2026-09-04', '2026-09-06', 'Sylt',  true, 9002),
  ('7e7e7e7e-0000-4000-8000-000000000003', '', '2026-10-02', '2026-10-04', 'Harz',  true, 9003),
  ('7e7e7e7e-0000-4000-8000-000000000004', '', '2023-05-05', '2023-05-07', 'Rhön',  false, 9004);

insert into public.invite_codes (code, label, max_uses, expires_at, weekend_id, revoked_at) values
  ('IWWALD',   'Volume 9001',          10, null,                      '7e7e7e7e-0000-4000-8000-000000000001', null),
  ('IWKUESTE', 'Volume 9002',         10, null,                      '7e7e7e7e-0000-4000-8000-000000000002', null),
  ('IWORGA',   'Orga, no weekend',  10, null,                      null,                                   null),
  ('IWBERGE1', 'Berge, used up',     1, null,                      '7e7e7e7e-0000-4000-8000-000000000003', null),
  ('IWBERGE2', 'Berge, expired',    10, now() - interval '1 day',  '7e7e7e7e-0000-4000-8000-000000000003', null),
  ('IWBERGE3', 'Berge, revoked',    10, null,                      '7e7e7e7e-0000-4000-8000-000000000003', now()),
  ('IWBERGE4', 'Berge, fine',       10, null,                      '7e7e7e7e-0000-4000-8000-000000000003', null);
update public.invite_codes set uses = 1 where code = 'IWBERGE1';

-- ------------------------------------------------------------------ signup

select tests.signup('iw-lena@example.com', '{"name":"Lena","invite_code":"iwwald"}'::jsonb) as lena_id \gset
select is(tests.weekends_of(:'lena_id'), array['Volume 9001'],
  'signing up with a weekend''s code gives her that weekend');
select is((select uses from public.invite_codes where code = 'IWWALD'), 1, 'and costs the code one use');

select tests.signup('iw-ute@example.com', '{"name":"Ute","invite_code":"IWKUESTE"}'::jsonb, false) as ute_id \gset
select is(tests.weekends_of(:'ute_id'), '{}'::text[], 'not before her address is proved');
update auth.users set email_confirmed_at = now() where id = :'ute_id';
select is(tests.weekends_of(:'ute_id'), array['Volume 9002'], 'but the moment it is');
update auth.users set email_confirmed_at = null where id = :'ute_id';
update auth.users set email_confirmed_at = now() where id = :'ute_id';
select is((select uses from public.invite_codes where code = 'IWKUESTE'), 1,
  'a second confirmation pays nothing and links nothing twice');

select tests.signup('iw-olga@example.com', '{"name":"Olga","invite_code":"IWORGA"}'::jsonb) as olga_id \gset
select is(tests.weekends_of(:'olga_id'), '{}'::text[], 'a code without a weekend gives none');
select tests.fill(:'olga_id');
select is(public.profile_missing(:'olga_id'), '{}'::text[], 'and she lacks nothing for it');
select tests.act_as(:'olga_id');
select lives_ok($$ select public.complete_profile() $$, 'so her profile completes without a weekend');
reset role;

-- ------------------------------------------------- she cannot set her weekends

select tests.act_as(:'lena_id');
select throws_ok($$ select public.set_weekends(array['7e7e7e7e-0000-4000-8000-000000000002']::uuid[]) $$,
  '42883', null, 'there is no set_weekends to call');
select throws_ok(
  $$ insert into public.profile_weekends (profile_id, weekend_id)
     values (auth.uid(), '7e7e7e7e-0000-4000-8000-000000000002') $$,
  '42501', null, 'she cannot link herself to a weekend');
select throws_ok($$ delete from public.profile_weekends where profile_id = auth.uid() $$,
  '42501', null, 'nor unlink herself from one');
select throws_ok(
  $$ update public.profile_weekends set weekend_id = '7e7e7e7e-0000-4000-8000-000000000002'
      where profile_id = auth.uid() $$,
  '42501', null, 'nor swap one');
select is(tests.weekends_of(:'lena_id'), array['Volume 9001'], 'hers are as the code made them');

-- --------------------------------------------------------------- redeem_invite

select results_eq(
  $$ select r ->> 'title', (r ->> 'volume')::integer from (select public.redeem_invite('  iwkueste ') as r) x $$,
  $$ select title, volume from public.weekends where title = 'Volume 9002' $$,
  'redeeming another weekend''s code (any case, blanks around) returns that weekend, with its volume');
select is(tests.weekends_of(:'lena_id'), array['Volume 9001', 'Volume 9002'], 'and makes it hers');
reset role;
select is((select uses from public.invite_codes where code = 'IWKUESTE'), 2, 'for one use of the code');
select tests.act_as(:'lena_id');

select throws_ok($$ select public.redeem_invite('IWKUESTE') $$,
  'invite_weekend_already_yours', 'the same weekend again is refused');
select throws_ok($$ select public.redeem_invite('IWWALD') $$,
  'invite_weekend_already_yours', 'so is the one she signed up with');
select throws_ok($$ select public.redeem_invite('NIEGEHOERT') $$,
  'invite_code_invalid', 'an unknown code is refused');
select throws_ok($$ select public.redeem_invite('   ') $$,
  'invite_code_required', 'a blank one too');
select throws_ok($$ select public.redeem_invite('IWORGA') $$,
  'invite_code_no_weekend', 'a code without a weekend cannot be redeemed');
select throws_ok($$ select public.redeem_invite('IWBERGE1') $$,
  'invite_code_exhausted', 'a used-up code is refused');
select throws_ok($$ select public.redeem_invite('IWBERGE2') $$,
  'invite_code_expired', 'an expired one');
select throws_ok($$ select public.redeem_invite('IWBERGE3') $$,
  'invite_code_revoked', 'a revoked one');
select is(tests.weekends_of(:'lena_id'), array['Volume 9001', 'Volume 9002'], 'refusals change nothing');
reset role;
select is((select uses from public.invite_codes where code = 'IWBERGE1'), 1, 'and cost nothing');
select is((select count(*)::int from public.invite_redemptions where account_id = :'lena_id'), 1,
  'the redemption is recorded, once');

select tests.act_as(:'olga_id');
select results_eq($$ select public.redeem_invite('IWBERGE4') ->> 'title' $$, $$ values ('Volume 9003') $$,
  'whoever joined with an Orga code gets her first weekend by redeeming');
reset role;

-- A banned member's token is refused by the request guard; the function asks too.
update public.accounts set banned_at = now() where id = :'ute_id';
select tests.act_as(:'ute_id');
select throws_ok($$ select public.redeem_invite('IWBERGE4') $$,
  'account_banned', 'a banned member redeems nothing');
reset role;
select set_config('request.jwt.claims', '', true);
update public.accounts set banned_at = null where id = :'ute_id';

select set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
set local role anon;
select throws_ok($$ select public.redeem_invite('IWBERGE4') $$,
  '42501', null, 'a visitor redeems nothing');
reset role;
select set_config('request.jwt.claims', '', true);

-- --------------------------------------------------------------- the Orga

select tests.signup('iw-nina@example.com', '{"name":"Nina","invite_code":"IWORGA"}'::jsonb) as nina_id \gset
update public.accounts set role = 'admin' where id = :'nina_id';

-- A member cannot use the Orga's functions on anyone, herself included.
select tests.act_as(:'lena_id');
select throws_ok(
  format($$ select public.admin_add_member_weekend(%L, '7e7e7e7e-0000-4000-8000-000000000003') $$, :'lena_id'),
  'admin_only', 'a member cannot add a weekend through the Orga');
select throws_ok(
  format($$ select public.admin_remove_member_weekend(%L, '7e7e7e7e-0000-4000-8000-000000000001') $$, :'lena_id'),
  'admin_only', 'nor remove one');
reset role;

select tests.act_as(:'nina_id');
select is(public.admin_add_member_weekend(:'lena_id', '7e7e7e7e-0000-4000-8000-000000000003'), true,
  'the Orga adds a weekend to a member');
select is(tests.weekends_of(:'lena_id'), array['Volume 9001', 'Volume 9002', 'Volume 9003'], 'and it is hers');
select results_eq(
  $$ select action, target_label, detail ->> 'weekend_title' from public.admin_log_entries(1) $$,
  $$ values ('member_weekend_added'::text, 'Lena'::text, 'Volume 9003'::text) $$,
  'the Protokoll says who got which weekend');
select is(public.admin_add_member_weekend(:'lena_id', '7e7e7e7e-0000-4000-8000-000000000003'), false,
  'adding it again changes nothing');
select is((select count(*)::int from public.admin_log_entries(50) where action = 'member_weekend_added'), 1,
  'and is not logged');
select throws_ok(
  format($$ select public.admin_add_member_weekend(%L, '7e7e7e7e-0000-4000-8000-000000000004') $$, :'lena_id'),
  'admin_weekend_unavailable', 'a retired weekend is not offered');
select throws_ok(
  format($$ select public.admin_add_member_weekend(%L, gen_random_uuid()) $$, :'lena_id'),
  'admin_weekend_unavailable', 'nor one that does not exist');
select throws_ok(
  $$ select public.admin_add_member_weekend(gen_random_uuid(), '7e7e7e7e-0000-4000-8000-000000000003') $$,
  'admin_member_unavailable', 'nor to somebody who does not exist');

select is(public.admin_remove_member_weekend(:'lena_id', '7e7e7e7e-0000-4000-8000-000000000001'), true,
  'the Orga removes a weekend from a member');
select is(tests.weekends_of(:'lena_id'), array['Volume 9002', 'Volume 9003'], 'and it is gone');
select results_eq(
  $$ select action, target_label, detail ->> 'weekend_title' from public.admin_log_entries(1) $$,
  $$ values ('member_weekend_removed'::text, 'Lena'::text, 'Volume 9001'::text) $$,
  'the Protokoll says so');
select is(public.admin_remove_member_weekend(:'lena_id', '7e7e7e7e-0000-4000-8000-000000000001'), false,
  'removing it again changes nothing');

reset role;
select tests.fill(:'lena_id');
select tests.act_as(:'lena_id');
select lives_ok($$ select public.complete_profile() $$, 'Lena completes her profile');
reset role;
select tests.act_as(:'nina_id');
select public.admin_remove_member_weekend(:'lena_id', '7e7e7e7e-0000-4000-8000-000000000002');
select is(public.admin_remove_member_weekend(:'lena_id', '7e7e7e7e-0000-4000-8000-000000000003'), true,
  'the Orga may take a complete member''s last weekend');
select is(tests.weekends_of(:'lena_id'), '{}'::text[], 'leaving her none');
reset role;
select isnt((select completed_at from public.profiles where id = :'lena_id'), null, 'and she stays complete');

-- ------------------------------------------------------------- what the Orga reads

select tests.act_as(:'nina_id');
select results_eq(
  format($$ select jsonb_array_length(public.admin_member(%L) -> 'weekends') $$, :'olga_id'),
  $$ values (1) $$,
  'admin_member lists her weekends');
select results_eq(
  format($$ select (public.admin_member(%L) -> 'weekends' -> 0) ->> 'title',
                   ((public.admin_member(%L) -> 'weekends' -> 0) ->> 'is_active')::boolean $$, :'olga_id', :'olga_id'),
  $$ values ('Volume 9003'::text, true) $$,
  'with title and whether it is still active');
reset role;
select id as kueste_id from public.invite_codes where code = 'IWKUESTE' \gset
select tests.act_as(:'nina_id');
select results_eq(
  format($$ select jsonb_array_length(public.admin_invite(%L) -> 'redeemed') $$, :'kueste_id'),
  $$ values (1) $$,
  'admin_invite names who redeemed the code');
select results_eq(
  format($$ select (public.admin_invite(%L) -> 'redeemed' -> 0) ->> 'name' $$, :'kueste_id'),
  $$ values ('Lena'::text) $$,
  'by name');
reset role;

-- ---------------------------------------------------------------- the host

-- The host signs up with a weekend's code like anybody; she stays at every
-- weekend all the same, and needs none for her profile.
select set_config('request.jwt.claims', '', true);
update public.accounts set is_host = false where is_host;
select tests.signup('iw-host@example.com', '{"name":"Gastgeberin","invite_code":"IWORGA"}'::jsonb) as host_id \gset
update public.accounts set role = 'admin', is_host = true where id = :'host_id';
select tests.fill(:'host_id');
select is(public.profile_missing(:'host_id'), '{}'::text[], 'the host lacks nothing without a weekend');
select tests.act_as(:'host_id');
select lives_ok($$ select public.complete_profile() $$, 'and completes as before');
reset role;
select is(public.is_host_account(:'host_id'), true, 'still the host');

select * from finish();
rollback;
