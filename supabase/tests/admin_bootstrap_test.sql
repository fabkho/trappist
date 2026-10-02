-- Who may change a role (#33):
--   supabase test db
--
-- A first admin has to be makeable from a trusted server-side context, and a
-- member holding an anon or authenticated token must never be able to promote
-- anyone. The member assertions act as a real member: `set local role
-- authenticated` with a jwt claim, never as the owner.
--
-- The role lives on `public.accounts` now, which gives a member two walls to
-- fail at: RLS, which never matches her row for an update, and the guard behind
-- it, which is what still holds when RLS does not — inside a security-definer
-- function the caller runs as the table owner.

begin;
select plan(9);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('ROLES', 'role tests', 10);

-- Confirmed unless a test says otherwise: an unconfirmed user is only half a
-- signup now, because the invite is consumed and the account made when the
-- address is proved, not when the code is asked for.
create or replace function tests.signup(p_email text, p_meta jsonb,
                                        p_confirmed boolean default true)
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

-- What a successful verifyOtp does to the row.
create or replace function tests.confirm(p_id uuid)
returns void language sql as $$
  update auth.users set email_confirmed_at = now() where id = p_id;
$$;

select tests.signup('nina@example.com', '{"name":"Nina","invite_code":"ROLES"}'::jsonb) as nina_id \gset
select tests.signup('rosa@example.com', '{"name":"Rosa","invite_code":"ROLES"}'::jsonb) as rosa_id \gset
select tests.signup('mira@example.com', '{"name":"Mira","invite_code":"ROLES"}'::jsonb) as mira_id \gset
select tests.signup('ida@example.com',  '{"name":"Ida","invite_code":"ROLES"}'::jsonb)  as ida_id \gset

-- --------------------------------------------- trusted server-side contexts

-- No JWT at all: a migration, psql, the SQL editor. This is how the first
-- admin is made (README).
select lives_ok(
  format($$ update public.accounts set role = 'admin' where id = %L $$, :'nina_id'),
  'a server-side context without a JWT can make the first admin');
select is((select role from public.accounts where id = :'nina_id'), 'admin',
  'the first admin holds the role');

-- service_role: an Edge Function or admin script with the secret key.
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select lives_ok(
  format($$ update public.accounts set role = 'admin' where id = %L $$, :'ida_id'),
  'a service_role request can set a role');
select set_config('request.jwt.claims', '', true);

-- ---------------------------------------------------------------- members

select set_config('request.jwt.claims',
  json_build_object('sub', :'rosa_id', 'role', 'authenticated')::text, true);
set local role authenticated;

-- Her own row is out of reach by RLS too: no update policy matches a member, so
-- this is not an error but a no-op. The role not moving is the assertion.
update public.accounts set role = 'admin' where id = auth.uid();
update public.accounts set role = 'admin' where id = :'mira_id';
reset role;
select is((select role from public.accounts where id = :'rosa_id'), 'member',
  'a member cannot promote themselves');
select is((select role from public.accounts where id = :'mira_id'), 'member',
  'a member cannot promote someone else');

-- The guard reads the request's claims, not the database role, so a member
-- request stays untrusted even inside a function that runs as the owner.
select throws_ok(
  format($$ update public.accounts set role = 'admin' where id = %L $$, :'rosa_id'),
  'role_change_forbidden', 'a member request is refused even when running as the owner');

-- A token without a role claim is not mistaken for a server-side context.
select set_config('request.jwt.claims', json_build_object('sub', :'rosa_id')::text, true);
select throws_ok(
  format($$ update public.accounts set role = 'admin' where id = %L $$, :'rosa_id'),
  'role_change_forbidden', 'claims without a role are not trusted');

-- ------------------------------------------------------------------ admins

select set_config('request.jwt.claims',
  json_build_object('sub', :'nina_id', 'role', 'authenticated')::text, true);
set local role authenticated;

select lives_ok(
  format($$ update public.accounts set role = 'admin' where id = %L $$, :'mira_id'),
  'an admin can promote a member');
reset role;
select is((select role from public.accounts where id = :'mira_id'), 'admin',
  'the promoted member holds the role');

select * from finish();
rollback;
