-- Chat pictures do not outlive their messages:
--   supabase test db
--
-- chat_media_sweep_batch() names what the Edge Function removes from storage:
-- the queued objects of messages that are gone (a deleted conversation, a
-- deleted account) and every object no message points at that is older than a
-- day. An object a message points at is never named, and the other member's
-- photo in the same chat stays until her own message goes. The triggers queue
-- the path and ask the function (pg_net) once per transaction; members touch
-- none of it.

begin;
select plan(30);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('SWEEP', 'sweep tests', 50);

create or replace function tests.member(p_name text)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          lower(p_name) || '-' || v_id || '@example.com',
          jsonb_build_object('terms_accepted', true, 'invite_code', 'SWEEP', 'name', p_name),
          now(), now(), now());
  update public.profiles
     set birth_date = '1985-06-15', city = 'Leipzig', lat = 51.3397, lng = 12.3731,
         genres = array['lyrik'], completed_at = now()
   where id = v_id;
  insert into public.books (profile_id, kind, position, title) values (v_id, 'top', 1, 'Emma');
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

-- An object as the Storage API leaves it, made p_age ago.
create or replace function tests.object(p_name text, p_age interval default interval '0')
returns void language sql as $$
  insert into storage.objects (bucket_id, name, metadata, created_at)
  values ('chat-media', p_name, jsonb_build_object('mimetype', 'image/jpeg', 'size', 1234), now() - p_age);
$$;

create or replace function tests.act_as(p_id uuid)
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
  set local role authenticated;
end;
$$;

-- A picture message from the sender, the object being there before.
create or replace function tests.picture(p_conv uuid, p_sender uuid, p_path text)
returns uuid language plpgsql as $$
declare v_id uuid;
begin
  perform tests.object(p_path);
  perform tests.act_as(p_sender);
  v_id := (public.send_media(p_conv, 'image', p_path, 800, 600, gen_random_uuid())).id;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return v_id;
end;
$$;

-- Whether the batch names the object (a development database may hold plenty of old orphans).
create or replace function tests.named(p_path text)
returns boolean language sql as $$
  select p_path = any(public.chat_media_sweep_batch(100000));
$$;

-- The transaction-wide "already asked" mark, so each step can ask again.
create or replace function tests.forget_kick()
returns void language sql as $$ select set_config('chat_media.kicked', '', true); $$;

select tests.member('Lena') as lena_id \gset
select tests.member('Mia')  as mia_id \gset
select tests.connect(:'lena_id', :'mia_id') as conv \gset

select format('%s/%s/%s.jpg', :'conv', :'lena_id', gen_random_uuid()) as lenas \gset
select format('%s/%s/%s.jpg', :'conv', :'mia_id', gen_random_uuid()) as mias \gset
select format('%s/%s/%s.jpg', :'conv', :'lena_id', gen_random_uuid()) as old_orphan \gset
select format('%s/%s/%s.jpg', :'conv', :'lena_id', gen_random_uuid()) as young_orphan \gset
select format('%s/%s/%s.jpg', :'conv', :'mia_id', gen_random_uuid()) as old_sent \gset

-- Vault knows nothing of the sweep here, whatever a seeded database holds.
delete from vault.secrets where name in ('chat_media_sweep_url', 'chat_media_sweep_secret');

select tests.picture(:'conv', :'lena_id', :'lenas') as lenas_msg \gset
select tests.picture(:'conv', :'mia_id', :'mias') as mias_msg \gset
select tests.object(:'old_orphan', interval '25 hours');
select tests.object(:'young_orphan', interval '2 hours');
-- Old, but a message points at it: sent late, still hers.
select tests.picture(:'conv', :'mia_id', :'old_sent');
update storage.objects set created_at = now() - interval '30 hours' where name = :'old_sent';

-- ------------------------------------------------------- what is an orphan

select is(tests.named(:'old_orphan'), true, 'an upload older than a day that no message points at is swept');
select is(tests.named(:'young_orphan'), false, 'a younger one stays: its message may be on its way');
select is(tests.named(:'old_sent'), false, 'an old object a message points at stays');
select is(tests.named(:'lenas') or tests.named(:'mias'), false, 'so do both members'' photos in the conversation');
-- Only this test's own objects (its conversation, whose id is this run's): the shared stack holds the
-- queued paths of other runs' deleted members, and counting those would say nothing about this one.
select is((select count(*)::int from public.chat_media_trash where path like :'conv' || '/%'), 0,
  'nothing of this conversation is queued while every message stands');
select is(array_length(public.chat_media_sweep_batch(1), 1), 1, 'the batch is at most the limit');
select is(public.chat_media_sweep_batch(100000, interval '1 hour') @> array[:'young_orphan'], true,
  'with a shorter grace the younger upload is named too');

-- ------------------------------------------------- an account goes, a chat stays

-- Lena deletes her account: the conversation stays for Mia, only Lena's message loses its path.
delete from auth.users where id = :'lena_id';
select is((select media_path from public.messages where id = :'lenas_msg'), null,
  'her message has no path any more');
select is((select count(*)::int from public.chat_media_trash where path = :'lenas'), 1,
  'her object is queued');
select is(tests.named(:'lenas'), true, 'and swept at once, however young it is');
select is(tests.named(:'mias'), false, 'Mia''s photo in the same chat stays while her message stands');
select is((select media_path from public.messages where id = :'mias_msg'), :'mias', 'her message still points at it');

select public.chat_media_sweep_done(array[:'lenas']);
select is((select count(*)::int from public.chat_media_trash where path = :'lenas'), 0,
  'once the function reports it, it is forgotten');

-- Mia leaves too: the conversation, with her message, goes.
delete from auth.users where id = :'mia_id';
select is((select count(*)::int from public.conversations where id = :'conv'), 0, 'the conversation is gone');
select is((select count(*)::int from public.chat_media_trash where path = :'mias'), 1,
  'her photo is queued with her message');
select is(tests.named(:'mias'), true, 'and swept');
select is(tests.named(:'old_sent'), true, 'so is the picture that was old and sent: its message went with the chat');

-- ------------------------------------------------ a single message goes

select tests.member('Ann') as ann_id \gset
select tests.member('Bea') as bea_id \gset
select tests.connect(:'ann_id', :'bea_id') as conv2 \gset
select format('%s/%s/%s.jpg', :'conv2', :'ann_id', gen_random_uuid()) as anns \gset
select format('%s/%s/%s.jpg', :'conv2', :'bea_id', gen_random_uuid()) as beas \gset
select tests.picture(:'conv2', :'ann_id', :'anns') as anns_msg \gset
select tests.picture(:'conv2', :'bea_id', :'beas') as beas_msg \gset

delete from public.messages where id = :'anns_msg';
select is(tests.named(:'anns'), true, 'a deleted message''s object is swept');
select is(tests.named(:'beas'), false, 'the other photo stays until her message goes');

-- A queued path a message points at again is not swept, and an object that is gone is forgotten.
insert into public.chat_media_trash (path) values (:'beas');
select format('%s/%s/%s.jpg', :'conv2', :'ann_id', gen_random_uuid()) as ghost \gset
insert into public.chat_media_trash (path) values (:'ghost');
select is(tests.named(:'beas'), false, 'a queued path that a message points at is not swept');
select is((select count(*)::int from public.chat_media_trash where path = :'beas'), 0, 'and leaves the queue');
select is(tests.named(:'ghost'), false, 'a queued path whose object is gone is not named');
select is((select count(*)::int from public.chat_media_trash where path = :'ghost'), 0, 'and leaves the queue');

-- ------------------------------------------------------------ the function

select tests.forget_kick();
select is((select count(*)::int from net.http_request_queue q where q.url like 'http://sweep.example.test/%'), 0,
  'without the address and secret in Vault, nobody is asked');

select vault.create_secret('http://sweep.example.test/functions/v1/chat-media-sweep', 'chat_media_sweep_url');
select vault.create_secret('test-sweep-secret', 'chat_media_sweep_secret');
select tests.picture(:'conv2', :'ann_id', format('%s/%s/%s.jpg', :'conv2', :'ann_id', gen_random_uuid()));
select tests.picture(:'conv2', :'ann_id', format('%s/%s/%s.jpg', :'conv2', :'ann_id', gen_random_uuid()));
select tests.forget_kick();
delete from public.messages where conversation_id = :'conv2' and sender_id = :'ann_id';
select is(
  (select row(count(*)::int, min(q.method), min(q.headers ->> 'x-sweep-secret'))::text
     from net.http_request_queue q where q.url = 'http://sweep.example.test/functions/v1/chat-media-sweep'),
  row(1, 'POST', 'test-sweep-secret')::text,
  'with both, two deleted messages ask the function once, with the secret');

-- ------------------------------------------------- only the server sweeps

select tests.act_as(:'bea_id');
select throws_ok($$ select public.chat_media_sweep_batch() $$, '42501', null, 'a member may not ask what to sweep');
select throws_ok($$ select public.chat_media_sweep_done(array['x']) $$, '42501', null, 'nor report it done');
select throws_ok($$ select * from public.chat_media_trash $$, '42501', null, 'nor read the queue');
select throws_ok($$ select public.chat_media_sweep_kick() $$, '42501', null, 'nor ask the function to run');
reset role;

set local role service_role;
select lives_ok($$ select public.chat_media_sweep_batch() $$, 'the service role may');
reset role;

select * from finish();
rollback;
