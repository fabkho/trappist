-- A weekend has no title, only a Volume number (20270320120000_weekends_volume_only.sql):
--   supabase test db
begin;
select plan(13);

create schema if not exists tests;

insert into public.invite_codes (code, label, max_uses) values ('VONLY', 'volume only tests', 10);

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

select tests.signup('vonina@example.com', '{"name":"Nina","invite_code":"VONLY"}'::jsonb) as admin_id \gset
update public.accounts set role = 'admin' where id = :'admin_id';

-- ------------------------------------------------------------ the label

-- Whatever a raw insert says, the title is „Volume N“ from the number.
insert into public.weekends (id, title, starts_on, ends_on, location, volume)
  values ('ac000000-0000-4000-8000-000000000001', 'Ein Titel', '2030-01-01', '2030-01-02', 'Eifel', 9401);
select is((select title from public.weekends where id = 'ac000000-0000-4000-8000-000000000001'),
  'Volume 9401', 'a typed title is replaced by „Volume N“');

update public.weekends set volume = 9402 where id = 'ac000000-0000-4000-8000-000000000001';
select is((select title from public.weekends where id = 'ac000000-0000-4000-8000-000000000001'),
  'Volume 9402', 'the label follows the number');

update public.weekends set title = 'Gekapert' where id = 'ac000000-0000-4000-8000-000000000001';
select is((select title from public.weekends where id = 'ac000000-0000-4000-8000-000000000001'),
  'Volume 9402', 'and cannot be overwritten');

select coalesce(max(volume), 0) as top from public.weekends \gset
insert into public.weekends (id, title, starts_on, ends_on, location)
  values ('ac000000-0000-4000-8000-000000000002', '', '2030-02-01', '2030-02-02', 'Harz');
select is((select title from public.weekends where id = 'ac000000-0000-4000-8000-000000000002'),
  'Volume ' || (:top + 1), 'without a number it is the next free Volume, labelled so');

select is((select count(*)::int from public.weekends where title <> 'Volume ' || volume), 0,
  'every weekend, the old ones included, is named after its number');

-- ------------------------------------------------------------ as the Orga

select set_config('request.jwt.claims',
  json_build_object('sub', :'admin_id', 'role', 'authenticated')::text, true);
set local role authenticated;

select public.admin_save_weekend(null, '2030-03-01', '2030-03-03', 'Spreewald') as made \gset
select is((select title from public.admin_weekends() where id = :'made'), 'Volume ' || (:top + 2),
  'a weekend made by the Orga has no title input: it reads „Volume N“ in admin_weekends()');
select throws_ok(
  format($$ select public.admin_save_weekend(null, '2030-03-01', '2030-03-03', 'Harz', true, %s) $$, :top + 2),
  '23505', 'admin_weekend_volume_taken', 'the number is unique');
select throws_ok(
  $$ select public.admin_save_weekend(null, '2030-03-01', '2030-03-03', 'Harz', true, 0) $$,
  '23514', 'admin_weekend_volume_invalid', 'and at least 1');

-- ------------------------------------------------------------ the default invite code

select code as c1 from public.admin_create_invite(null, 5, null, :'made') \gset
select is(:'c1'::text, 'VOLUME' || (:top + 2), 'a weekend''s code defaults to its volume: VOLUME<n>');
select code as c2 from public.admin_create_invite(null, 5, null, :'made') \gset
select is(:'c2'::text, 'VOLUME' || (:top + 2) || '-2', 'taken, it gets a suffix: VOLUME<n>-2');
select is((select label from public.admin_invites() where code = :'c1'), 'Volume ' || (:top + 2),
  'its label is the weekend''s „Volume N“');
select is((select code from public.admin_create_invite(null, 5, null, :'made', 'mein-code')), 'MEIN-CODE',
  'she can still type her own');
select is((select weekend_title from public.admin_invites() where code = :'c1'), 'Volume ' || (:top + 2),
  'the invite list names the weekend „Volume N“');

select * from finish();
rollback;
