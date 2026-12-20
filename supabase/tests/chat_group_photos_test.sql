-- The group picture (docs/plans/groups.md, G9):
--   supabase test db
--
-- The private bucket chat-group-photos: its shape; an active member reads the group's pictures, an admin writes them into the
-- group's folder, nobody else does (a plain member, an outsider, a member who left, one who was removed). set_group_photo:
-- admins only, an uploaded object with its face, nobody else's, the line group_photo, none for the same picture again,
-- null takes it away. The replaced pair goes to chat_media_trash and chat_media_sweep_batch names it; the current pair
-- never; a deleted group queues its pictures; an old upload nothing points at is swept after its grace.

begin;
select plan(47);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('GROUPS', 'group tests', 200);

create or replace function tests.member(p_name text, p_complete boolean default true)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          lower(p_name) || '-' || v_id || '@example.com',
          jsonb_build_object('terms_accepted', true, 'invite_code', 'GROUPS', 'name', p_name),
          now(), now(), now());
  update public.profiles
     set birth_date = '1985-06-15', city = 'Leipzig', lat = 51.3397, lng = 12.3731, genres = array['lyrik']
   where id = v_id;
  insert into public.books (profile_id, kind, position, title) values (v_id, 'top', 1, 'Emma');
  if p_complete then
    update public.profiles set completed_at = now() where id = v_id;
  end if;
  return v_id;
end;
$$;

create or replace function tests.connect(p_a uuid, p_b uuid)
returns uuid language plpgsql as $$
declare v_id uuid;
begin
  insert into public.connections (requester_id, addressee_id, status, responded_at)
  values (p_a, p_b, 'accepted', now())
  returning id into v_id;
  return (select id from public.conversations where connection_id = v_id);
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


create or replace function tests.group_of(p_creator uuid, p_title text, p_members uuid[])
returns uuid language plpgsql as $$
declare v_id uuid;
begin
  perform tests.act_as(p_creator);
  v_id := public.create_group(p_title, p_members, gen_random_uuid());
  reset role;
  update public.chat_groups set created_at = now() - interval '2 days' where conversation_id = v_id;
  update public.chat_group_rate_log set created_at = now() - interval '2 days' where actor_id = p_creator;
  return v_id;
end;
$$;

-- A photo and its face as the Storage API leaves them (the bytes do not matter here), as the caller.
create or replace function tests.upload(p_name text)
returns void language sql as $$
  insert into storage.objects (bucket_id, name, owner_id, metadata)
  values ('chat-group-photos', p_name, auth.uid()::text, jsonb_build_object('mimetype', 'image/jpeg', 'size', 1234));
$$;

create or replace function tests.seen(p_name text)
returns integer language sql security invoker as $$
  select count(*)::int from storage.objects where bucket_id = 'chat-group-photos' and name = p_name;
$$;

create or replace function tests.in_batch(p_name text)
returns boolean language sql as $$
  select p_name = any(public.chat_media_sweep_batch(100000, interval '24 hours', 'chat-group-photos'));
$$;

grant usage on schema tests to authenticated;
grant execute on all functions in schema tests to authenticated;

select tests.member('Ida')   as ida \gset
select tests.member('Berit') as berit \gset
select tests.member('Clara') as clara \gset
select tests.member('Dora')  as dora \gset
select tests.member('Emma')  as emma \gset

select tests.member('Hanna', false) as hanna \gset
select tests.member('Ines') as ines \gset
select tests.member('Jana') as jana \gset
update public.accounts set banned_at = now() where id = :'ines';
update public.accounts set role = 'admin', hidden = true where id = :'jana';
select tests.connect(:'ida', :'berit') \gset
select tests.connect(:'ida', :'clara') \gset
select tests.connect(:'ida', :'dora') \gset

select tests.group_of(:'ida', 'Krimi-Runde', array[:'berit', :'clara', :'dora']::uuid[]) as g \gset
select tests.group_of(:'ida', 'Andere', array[:'berit', :'clara']::uuid[]) as g2 \gset
select format('%s/photo-1000.jpg', :'g') as p1 \gset
select format('%s/photo-1000-256.jpg', :'g') as f1 \gset
select format('%s/photo-2000.jpg', :'g') as p2 \gset
select format('%s/photo-2000-256.jpg', :'g') as f2 \gset
select format('%s/photo-3000.jpg', :'g2') as other \gset

-- ------------------------------------------------------------------- bucket

select is((select public from storage.buckets where id = 'chat-group-photos'), false, 'the bucket is private');
select is((select file_size_limit from storage.buckets where id = 'chat-group-photos'), 2097152::bigint, 'two megabytes');
select is((select allowed_mime_types from storage.buckets where id = 'chat-group-photos'), array['image/jpeg', 'image/webp'], 'JPEG and WebP');

-- ----------------------------------------------------------------- uploading

select tests.act_as(:'berit');
select throws_ok(format($$ select tests.upload(%L) $$, :'p1'), '42501', null, 'a plain member does not write');
reset role;
select tests.act_as(:'emma');
select throws_ok(format($$ select tests.upload(%L) $$, :'p1'), '42501', null, 'an outsider does not write');
reset role;
select tests.act_as(:'ida');
select lives_ok(format($$ select tests.upload(%L) $$, :'p1'), 'an admin writes the photo into the group''s folder');
select lives_ok(format($$ select tests.upload(%L) $$, :'f1'), 'and its face');
select throws_ok(format($$ select tests.upload(%L) $$, format('%s/avatar.jpg', :'g')), '42501', null, 'not under another name');
select throws_ok(format($$ select tests.upload(%L) $$, format('%s/photo-1.png', :'g')), '42501', null, 'not as another type of name');
select throws_ok(format($$ select tests.upload(%L) $$, format('%s/x/photo-1.jpg', :'g')), '42501', null, 'not in a sub-folder');
select throws_ok(format($$ select tests.upload(%L) $$, 'not-a-uuid/photo-1.jpg'), '42501', null, 'not outside a group''s folder');
reset role;

select tests.act_as(:'ida');
select tests.upload(:'other') \gset
select tests.upload(format('%s/photo-3000-256.jpg', :'g2')) \gset
reset role;

-- ------------------------------------------------------------------- reading

select tests.act_as(:'berit');
select is(tests.seen(:'p1'), 1, 'a member reads the picture');
select is(tests.seen(:'f1'), 1, 'and its face');
reset role;
select tests.act_as(:'emma');
select is(tests.seen(:'p1'), 0, 'an outsider reads nothing');
reset role;
select tests.act_as(:'dora');
select lives_ok(format($$ select public.leave_group(%L) $$, :'g'), 'a member leaves');
select is(tests.seen(:'f1'), 0, 'and reads the picture no more');
reset role;
select tests.act_as(:'ida');
select lives_ok(format($$ select public.remove_group_member(%L, %L) $$, :'g', :'clara'), 'a member is removed');
reset role;
select tests.act_as(:'clara');
select is(tests.seen(:'f1'), 0, 'and reads it no more either');
reset role;

-- ----------------------------------------------------------- set_group_photo

select tests.act_as(:'berit');
select throws_ok(format($$ select public.set_group_photo(%L, %L) $$, :'g', :'p1'), 'group_not_admin', 'a member is no admin');
reset role;
select tests.act_as(:'emma');
select throws_ok(format($$ select public.set_group_photo(%L, %L) $$, :'g', :'p1'), 'group_unavailable', 'an outsider has no group');
reset role;
select tests.act_as(:'ida');
select throws_ok(format($$ select public.set_group_photo(%L, %L) $$, :'g', :'p2'), 'group_photo_missing', 'an object that is not there');
select throws_ok(format($$ select public.set_group_photo(%L, %L) $$, :'g', :'f1'), 'group_photo_invalid', 'the face is not the photo');
select throws_ok(format($$ select public.set_group_photo(%L, %L) $$, :'g', :'other'), 'group_photo_invalid', 'another group''s folder');
select throws_ok(format($$ select public.set_group_photo(%L, %L) $$, :'g', 'garbage'), 'group_photo_invalid', 'a name of no shape');
select lives_ok(format($$ select public.set_group_photo(%L, %L) $$, :'g', :'p1'), 'an admin sets the picture');
select is(public.group_info(:'g') ->> 'photo_path', :'p1', 'group_info says it');
reset role;
select is((select count(*)::int from public.messages where conversation_id = :'g' and body = 'group_photo'), 1, 'the line group_photo');
select tests.act_as(:'ida');
select public.set_group_photo(:'g', :'p1');
reset role;
select is((select count(*)::int from public.messages where conversation_id = :'g' and body = 'group_photo'), 1, 'the same picture again says nothing');
reset role;
select is(tests.in_batch(:'p1') or tests.in_batch(:'f1'), false, 'the sweep leaves the current pair');

-- Replaced: the old pair goes to the trash.
select tests.act_as(:'ida');
select tests.upload(:'p2') \gset
select tests.upload(:'f2') \gset
select public.set_group_photo(:'g', :'p2');
reset role;
select is((select count(*)::int from public.chat_media_trash where bucket = 'chat-group-photos' and path in (:'p1', :'f1')), 2,
  'a replaced picture and its face are queued');
select is(tests.in_batch(:'p1') and tests.in_batch(:'f1') and not tests.in_batch(:'p2'), true, 'the sweep names the old pair only');

-- Taken away.
select tests.act_as(:'ida');
select lives_ok(format($$ select public.set_group_photo(%L, null) $$, :'g'), 'an admin takes it away');
reset role;
select is((select photo_path from public.chat_groups where conversation_id = :'g'), null, 'no picture');
select is(tests.in_batch(:'p2') and tests.in_batch(:'f2'), true, 'and its pair is queued');

-- An old upload nothing points at is swept after its grace; a young one is not.
update storage.objects set created_at = now() - interval '3 days' where bucket_id = 'chat-group-photos' and name = :'other';
select is(tests.in_batch(:'other'), true, 'an old unused upload is swept');

-- A deleted group queues its pictures.
select tests.act_as(:'ida');
select public.set_group_photo(:'g2', :'other');
reset role;
select is(tests.in_batch(:'other'), false, 'a used one is not');
delete from public.conversations where id = :'g2';
select is((select count(*)::int from public.chat_media_trash where bucket = 'chat-group-photos' and path = :'other'), 1,
  'a deleted group queues its picture');

-- ------------------------------------------------- a community's picture (D5)

select tests.act_as(:'ida');
select public.create_community('Offene Foto', 'Text', null, gen_random_uuid()) as c \gset
select format('%s/photo-4000.jpg', :'c') as cp \gset
select format('%s/photo-4000-256.jpg', :'c') as cf \gset
select lives_ok(format($$ select tests.upload(%L) $$, :'cp'), 'a community admin uploads into the community''s folder');
select lives_ok(format($$ select tests.upload(%L) $$, :'cf'), 'and its face');
select lives_ok(format($$ select public.set_group_photo(%L, %L) $$, :'c', :'cp'), 'set_group_photo works for a community admin');
select is((public.group_info(:'c') ->> 'photo_path'), :'cp', 'group_info says it');
reset role;
select tests.act_as(:'emma');
select is(tests.seen(:'cp'), 1, 'a non-member reads the public community picture');
select is(tests.seen(:'cf'), 1, 'and its face');
select is(tests.seen(:'p1'), 0, 'a non-member still reads no private group picture');
reset role;
select tests.act_as(:'hanna');
select is(tests.seen(:'cp'), 0, 'an unfinished profile reads no community picture');
reset role;
select tests.act_as(:'ines');
select is(tests.seen(:'cp'), 0, 'a banned member reads no community picture');
reset role;
select tests.act_as(:'jana');
select is(tests.seen(:'cp'), 0, 'a hidden member reads no community picture');
reset role;

select * from finish();
rollback;
