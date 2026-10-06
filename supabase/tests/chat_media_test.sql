-- Photos and GIFs in the chat:
--   supabase test db
--
-- The private bucket chat-media: the two members of a conversation read its
-- pictures, nobody else (a stranger, a member across a block, a banned one);
-- the sender writes only into her own folder of a conversation she may write
-- into; send_media refuses a foreign or missing object and a wrong type; the
-- inbox, the push, the export and the account deletion know about pictures.

begin;
select plan(39);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('MEDIA', 'media tests', 50);

create or replace function tests.member(p_name text, p_complete boolean default true)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          lower(p_name) || '-' || v_id || '@example.com',
          jsonb_build_object('terms_accepted', true, 'invite_code', 'MEDIA', 'name', p_name),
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

-- An object as the Storage API leaves it (the bytes do not matter here).
create or replace function tests.object(p_name text, p_mime text)
returns void language sql as $$
  insert into storage.objects (bucket_id, name, metadata)
  values ('chat-media', p_name, jsonb_build_object('mimetype', p_mime, 'size', 1234));
$$;

create or replace function tests.act_as(p_id uuid)
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
  set local role authenticated;
end;
$$;

create or replace function tests.visible(p_name text)
returns integer language sql security invoker as $$
  select count(*)::int from storage.objects where bucket_id = 'chat-media' and name = p_name;
$$;

grant usage on schema tests to authenticated;
grant execute on all functions in schema tests to authenticated;

select tests.member('Lena') as lena_id \gset
select tests.member('Mia')  as mia_id \gset
select tests.member('Olga') as olga_id \gset
select tests.connect(:'lena_id', :'mia_id') as conv \gset

select format('%s/%s/%s.jpg', :'conv', :'lena_id', gen_random_uuid()) as photo \gset
select format('%s/%s/%s.gif', :'conv', :'lena_id', gen_random_uuid()) as gif \gset
select format('%s/%s/%s.jpg', :'conv', :'mia_id', gen_random_uuid()) as mias \gset
select tests.object(:'photo', 'image/jpeg');
select tests.object(:'gif', 'image/gif');
select tests.object(:'mias', 'image/jpeg');

-- ------------------------------------------------------------------ bucket

select is((select public from storage.buckets where id = 'chat-media'), false, 'the bucket is private');
select is((select file_size_limit from storage.buckets where id = 'chat-media'), 2097152::bigint,
  'at most 2 MB a picture');
select is((select allowed_mime_types from storage.buckets where id = 'chat-media'),
  array['image/jpeg', 'image/webp', 'image/gif'], 'JPEG, WebP and GIF only');

-- ------------------------------------------------------------------- read

select tests.act_as(:'mia_id');
select is(tests.visible(:'photo'), 1, 'the other member reads her picture');
select is(tests.visible(:'mias'), 1, 'and her own');
reset role;

select tests.act_as(:'olga_id');
select is(tests.visible(:'photo'), 0, 'a stranger does not');
reset role;

-- ------------------------------------------------------------------ write

select tests.act_as(:'lena_id');
select lives_ok(
  format($$ insert into storage.objects (bucket_id, name, owner_id, metadata)
            values ('chat-media', %L, auth.uid()::text, '{"mimetype":"image/jpeg"}') $$,
         format('%s/%s/%s.jpg', :'conv', :'lena_id', gen_random_uuid())),
  'she writes a photo into her folder of the conversation');
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name, metadata)
            values ('chat-media', %L, '{"mimetype":"image/jpeg"}') $$,
         format('%s/%s/%s.jpg', :'conv', :'mia_id', gen_random_uuid())),
  '42501', null, 'not into the other member''s folder');
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name, metadata)
            values ('chat-media', %L, '{"mimetype":"image/jpeg"}') $$,
         format('%s/%s/%s.jpg', gen_random_uuid(), :'lena_id', gen_random_uuid())),
  '42501', null, 'not into a conversation that is not hers');
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name, metadata)
            values ('chat-media', %L, '{"mimetype":"image/jpeg"}') $$,
         format('%s/%s/x.jpg', :'conv', :'lena_id')),
  '42501', null, 'nor under a name the rules do not make');
update storage.objects set name = name || '.x' where name = :'photo';
reset role;
select is((select count(*)::int from storage.objects where name = :'photo'), 1,
  'a picture is never replaced (no update reaches it)');

select tests.act_as(:'olga_id');
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name, metadata)
            values ('chat-media', %L, '{"mimetype":"image/jpeg"}') $$,
         format('%s/%s/%s.jpg', :'conv', :'olga_id', gen_random_uuid())),
  '42501', null, 'a stranger writes nothing into the conversation');
reset role;

-- ------------------------------------------------------------- send_media

select tests.act_as(:'lena_id');
select is((public.send_media(:'conv', 'image', :'photo', 1200, 900, gen_random_uuid())).media_path, :'photo',
  'she sends her photo');
select is((select row(kind, body, media_kind, media_width, media_height)::text
             from public.messages where media_path = :'photo'),
  row('media', '', 'image', 1200, 900)::text, 'a media message: kind, empty body, the picture''s size');

select gen_random_uuid() as gif_client \gset
select is((public.send_media(:'conv', 'gif', :'gif', 200, 150, :'gif_client')).media_kind, 'gif', 'and a GIF');
select is((public.send_media(:'conv', 'gif', :'gif', 200, 150, :'gif_client')).media_path, :'gif',
  'sending it again (a lost answer) is the same message');
select is((select count(*)::int from public.messages where media_path = :'gif'), 1, 'once');

select throws_ok(format($$ select public.send_media(%L, 'image', %L, 10, 10, gen_random_uuid()) $$, :'conv', :'mias'),
  'media_path_invalid', 'not the other member''s picture');
select throws_ok(format($$ select public.send_media(%L, 'image', %L, 10, 10, gen_random_uuid()) $$, :'conv', :'photo'),
  'media_path_invalid', 'nor one already sent');
select throws_ok(
  format($$ select public.send_media(%L, 'image', %L, 10, 10, gen_random_uuid()) $$, :'conv',
         format('%s/%s/%s.jpg', :'conv', :'lena_id', gen_random_uuid())),
  'media_missing', 'nor one that is not there');
select throws_ok(
  format($$ select public.send_media(%L, 'image', %L, 10, 10, gen_random_uuid()) $$, gen_random_uuid(), :'photo'),
  'media_path_invalid', 'nor one of another conversation');
reset role;
select format('%s/%s/%s.webp', :'conv', :'lena_id', gen_random_uuid()) as gif_as_webp \gset
select tests.object(:'gif_as_webp', 'image/webp');
select tests.act_as(:'lena_id');
select throws_ok(format($$ select public.send_media(%L, 'gif', %L, 10, 10, gen_random_uuid()) $$, :'conv', :'gif_as_webp'),
  'media_type_invalid', 'a GIF has to be a GIF');
select throws_ok(format($$ select public.send_media(%L, 'video', %L, 10, 10, gen_random_uuid()) $$, :'conv', :'gif_as_webp'),
  'media_kind_unknown', 'photos and GIFs only');
select throws_ok(format($$ select public.send_media(%L, 'image', %L, 0, 10, gen_random_uuid()) $$, :'conv', :'gif_as_webp'),
  'media_size_invalid', 'with a size');
select is(public.chat_media_post_allowed(:'conv'), true, 'the function may store a GIF for her here');
select is(public.gifs_allowed(), true, 'and she may search GIFs');
reset role;

select tests.act_as(:'olga_id');
select throws_ok(format($$ select public.send_media(%L, 'image', %L, 10, 10, gen_random_uuid()) $$, :'conv', :'photo'),
  'media_path_invalid', 'a stranger cannot post it');
select is(public.chat_media_post_allowed(:'conv'), false, 'nor have a GIF stored there');
reset role;

-- ------------------------------------------------------------ inbox, push

select tests.act_as(:'mia_id');
select results_eq(
  format($$ select e ->> 'last_kind', e ->> 'last_media_kind', e ->> 'last_body'
             from jsonb_array_elements(public.inbox() -> 'conversations') e
            where e ->> 'conversation_id' = %L $$, :'conv'),
  $$ values ('media'::text, 'gif'::text, null::text) $$,
  'the inbox says what the last message was: a GIF, with no body');
reset role;

select is((select media from public.push_events where actor = :'lena_id' and kind = 'message'
            order by created_at desc limit 1), null::text,
  'no device of Mia: no push event (push_wanted), as for any message');
select is((public.push_delivery(gen_random_uuid())), null::jsonb, 'an unknown event is nothing to send');
insert into public.push_events (recipient, kind, actor, conversation_id, media)
  values (:'mia_id', 'message', :'lena_id', :'conv', 'gif') returning id as ev \gset
select is(public.push_delivery(:'ev') ->> 'media', 'gif', 'the push function learns it was a GIF');

-- --------------------------------------------------- blocks, bans, export

insert into public.blocks (blocker_id, blocked_id) values (:'mia_id', :'lena_id');
select tests.act_as(:'mia_id');
select is(tests.visible(:'photo'), 0, 'after a block the pictures are gone for her');
reset role;
select tests.act_as(:'lena_id');
select is(tests.visible(:'mias'), 0, 'and for the blocked one');
reset role;
delete from public.blocks where blocker_id = :'mia_id';

select set_config('request.jwt.claims', '', true);
update public.accounts set banned_at = now() where id = :'lena_id';
select tests.act_as(:'mia_id');
select is(tests.visible(:'photo'), 0, 'a banned member''s pictures are not readable');
reset role;
select set_config('request.jwt.claims', '', true);
update public.accounts set banned_at = null where id = :'lena_id';

select tests.act_as(:'lena_id');
select results_eq(
  format($$ select m -> 'media' ->> 'kind', m -> 'media' ->> 'path'
             from jsonb_array_elements(public.export_my_data() -> 'conversations') c,
                  jsonb_array_elements(c -> 'messages') m
            where m -> 'media' ->> 'path' = %L $$, :'photo'),
  format($$ values ('image'::text, %L::text) $$, :'photo'),
  'her export lists the photo with its path');
select is((select count(*)::int from public.my_chat_media()), 4, 'my_chat_media names her objects for the deletion');
reset role;

-- ----------------------------------------------------------- deleting her

delete from auth.users where id = :'lena_id';
select is((select count(*)::int from public.messages where conversation_id = :'conv' and kind = 'media'
             and media_path is null and sender_id is null), 2,
  'her pictures leave the conversation with her: the messages stay, anonymised, without a path');
select tests.act_as(:'mia_id');
select is((select count(*)::int from public.messages where conversation_id = :'conv' and kind = 'media'), 2,
  'Mia still sees that there was a picture');
reset role;

select * from finish();
rollback;
