-- The host needs no weekends (spec 4.2, 4.6):
--   supabase test db
--
-- The host (accounts.is_host) is at every weekend. Since weekends come from
-- invite codes (20261231120000_weekends_from_invites.sql) nobody needs one to
-- complete a profile, so what is left to hold is that the host stays as she
-- was: is_host_account() says so, she completes without a weekend, and a
-- weekend link she has does not change any of that. The seed's host steps
-- aside for the length of the transaction (one host at most).

begin;
select plan(8);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('HOSTWE', 'host weekends tests', 10);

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

-- Everything but the weekends, so only they can be missing.
create or replace function tests.all_but_weekends(p_id uuid)
returns void language plpgsql as $$
begin
  update public.profiles
     set name = 'Gast', birth_date = '1980-03-01', city = 'Kassel', lat = 51.31, lng = 9.48,
         genres = array['lyrik']
   where id = p_id;
  insert into public.books (profile_id, kind, position, title) values (p_id, 'top', 1, 'Emma'), (p_id, 'top', 2, 'Persuasion'), (p_id, 'top', 3, 'Mansfield Park');
end;
$$;

insert into public.weekends (id, title, starts_on, ends_on, location) values
  ('5c5c5c5c-0000-4000-8000-000000000001', 'Hostwochenende', '2026-09-04', '2026-09-06', 'Eifel');

select tests.signup('host-weekends-host@example.com', '{"invite_code":"HOSTWE"}'::jsonb) as host_id \gset
select tests.signup('host-weekends-mia@example.com', '{"invite_code":"HOSTWE"}'::jsonb) as mia_id \gset
select tests.all_but_weekends(:'host_id');
select tests.all_but_weekends(:'mia_id');

-- Made host server-side, as the README does it.
update public.accounts set is_host = false where is_host;
update public.accounts set role = 'admin', is_host = true where id = :'host_id';

-- ----------------------------------------------------------- profile_missing

select is(public.profile_missing(:'host_id'), '{}'::text[],
  'the host lacks nothing without a weekend');
select is(public.profile_missing(:'mia_id'), '{}'::text[],
  'nor does a member any more: weekends come from codes');
select is(public.is_host_account(:'host_id'), true, 'the host is still the host');
select is(public.is_host_account(:'mia_id'), false, 'and the member is not');

-- ------------------------------------------------------------ complete_profile

select tests.act_as(:'host_id');
select lives_ok($$ select public.complete_profile() $$,
  'the host completes hers without one');
select isnt((select completed_at from public.profiles where id = auth.uid()), null,
  'and it is complete');

-- ---------------------------------------------- a link she has changes nothing

reset role;
insert into public.profile_weekends (profile_id, weekend_id)
  values (:'host_id', '5c5c5c5c-0000-4000-8000-000000000001');
delete from public.profile_weekends where profile_id = :'host_id';
select is((select count(*)::int from public.profile_weekends where profile_id = :'host_id'), 0,
  'the Orga may take a link of hers away');
select isnt((select completed_at from public.profiles where id = :'host_id'), null,
  'and she stays complete');

select * from finish();
rollback;
