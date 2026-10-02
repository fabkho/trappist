-- Profile photos in storage (#9):
--   supabase test db
--
-- The bucket's shape, and the policies on storage.objects that keep each
-- member to her own folder. Size and type limits are enforced by the storage
-- API before it writes an object row, so they are exercised from the web data
-- layer (web/tests/profile.test.ts), not here.

begin;
select plan(14);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('PHOTO', 'avatar tests', 10);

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

select tests.signup('rosa@example.com', '{"name":"Rosa","invite_code":"PHOTO"}'::jsonb) as rosa_id \gset
select tests.signup('mira@example.com', '{"name":"Mira","invite_code":"PHOTO"}'::jsonb) as mira_id \gset

insert into storage.objects (bucket_id, name, owner, owner_id)
  values ('avatars', :'mira_id' || '/avatar.jpg', :'mira_id', :'mira_id');

-- Storage refuses deletes straight at its tables unless asked; the policies are
-- what is under test here, not that safety catch.
set local storage.allow_delete_query = 'true';

-- -------------------------------------------------------------------- bucket

select is((select public from storage.buckets where id = 'avatars'), true,
  'the avatars bucket is public-read');
select is((select file_size_limit from storage.buckets where id = 'avatars'), 2097152::bigint,
  'and takes photos up to 2 MB');
select is((select allowed_mime_types from storage.buckets where id = 'avatars'),
  array['image/jpeg', 'image/webp'], 'as JPEG or WebP only');

-- ------------------------------------------------------------- as a member

select tests.act_as(:'rosa_id');

select lives_ok(
  format($$ insert into storage.objects (bucket_id, name, owner, owner_id)
            values ('avatars', %L, auth.uid(), auth.uid()) $$, :'rosa_id' || '/avatar.jpg'),
  'a member uploads a photo into her own folder');
select is((select count(*)::int from storage.objects
           where bucket_id = 'avatars' and name = :'rosa_id' || '/avatar.jpg'), 1,
  'and can find it again (replacing it needs that)');

update storage.objects set metadata = '{"size": 1}'
  where bucket_id = 'avatars' and name = :'rosa_id' || '/avatar.jpg';
select is((select metadata ->> 'size' from storage.objects
           where bucket_id = 'avatars' and name = :'rosa_id' || '/avatar.jpg'), '1',
  'she may replace it');

select throws_ok(
  format($$ insert into storage.objects (bucket_id, name, owner, owner_id)
            values ('avatars', %L, auth.uid(), auth.uid()) $$, :'mira_id' || '/fake.jpg'),
  '42501', null, 'but not put anything into somebody else''s folder');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name, owner, owner_id)
     values ('avatars', 'avatar.jpg', auth.uid(), auth.uid()) $$,
  '42501', null, 'nor outside any folder');

select is((select count(*)::int from storage.objects
           where bucket_id = 'avatars' and name = :'mira_id' || '/avatar.jpg'), 0,
  'other members'' photos are not listable: they are reached by public URL only');

update storage.objects set metadata = '{"hijacked": true}'
  where bucket_id = 'avatars' and name = :'mira_id' || '/avatar.jpg';
delete from storage.objects where bucket_id = 'avatars' and name = :'mira_id' || '/avatar.jpg';

select lives_ok(
  format($$ delete from storage.objects where bucket_id = 'avatars' and name = %L $$,
         :'rosa_id' || '/avatar.jpg'),
  'she may delete her own photo');
select is((select count(*)::int from storage.objects
           where bucket_id = 'avatars' and name = :'rosa_id' || '/avatar.jpg'), 0,
  'and then it is gone');

reset role;
select is((select count(*)::int from storage.objects
           where bucket_id = 'avatars' and name = :'mira_id' || '/avatar.jpg'
             and not coalesce(metadata, '{}') ? 'hijacked'), 1,
  'while somebody else''s photo can be neither changed nor deleted');

-- ---------------------------------------------------------------- as a visitor

select set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
set local role anon;
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name) values ('avatars', %L) $$,
         :'rosa_id' || '/avatar.jpg'),
  '42501', null, 'a visitor uploads nothing');
select is((select count(*)::int from storage.objects where bucket_id = 'avatars'), 0,
  'and lists nothing');

reset role;
select * from finish();
rollback;
