-- The book search's rule (books_allowed), asked by the Edge Function `books`:
--   supabase test db
--
-- A member with a profile may search, also while her profile is not complete
-- yet (the wizard's book steps); a banned one and nobody signed in may not.

begin;
select plan(6);

create schema if not exists tests;

insert into public.invite_codes (code, label, max_uses) values ('BOOKSEARCH', 'book search tests', 10);

create or replace function tests.book_member(p_name text, p_complete boolean)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          lower(p_name) || '-' || v_id || '@example.com',
          jsonb_build_object('terms_accepted', true, 'invite_code', 'BOOKSEARCH', 'name', p_name),
          now(), now(), now());
  if p_complete then
    update public.profiles
       set birth_date = '1985-06-15', city = 'Leipzig', lat = 51.3397, lng = 12.3731, genres = array['lyrik']
     where id = v_id;
    insert into public.books (profile_id, kind, position, title) values (v_id, 'top', 1, 'Emma');
    update public.profiles set completed_at = now() where id = v_id;
  end if;
  return v_id;
end;
$$;

create or replace function tests.book_act_as(p_id uuid)
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
  set local role authenticated;
end;
$$;

grant usage on schema tests to authenticated;
grant execute on all functions in schema tests to authenticated;

select tests.book_member('Rosa', true) as rosa_id \gset
select tests.book_member('Wanda', false) as wanda_id \gset

select tests.book_act_as(:'rosa_id');
select is(public.books_allowed(), true, 'a member may search books');
reset role;

select tests.book_act_as(:'wanda_id');
select is(public.books_allowed(), true, 'also in the wizard, before her profile is complete');
reset role;

select set_config('request.jwt.claims', '', true);
update public.accounts set banned_at = now() where id = :'rosa_id';
select tests.book_act_as(:'rosa_id');
select is(public.books_allowed(), false, 'a banned member may not');
reset role;

select set_config('request.jwt.claims', '', true);
set local role anon;
select throws_ok($$ select public.books_allowed() $$, '42501', null, 'nobody signed in may not even ask');
reset role;

select ok(not has_function_privilege('anon', 'public.books_allowed()', 'execute'), 'anon has no grant');
select ok(has_function_privilege('authenticated', 'public.books_allowed()', 'execute'), 'members do');

select * from finish();
rollback;
