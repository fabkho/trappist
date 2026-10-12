-- Voice messages in the chat (r6):
--   supabase test db
--
-- A voice message is a media message of media_kind voice: its recording lives in the private bucket
-- chat-media ({conversation}/{sender}/{uuid}.m4a|webm|ogg, ≤ 3 MB, audio/mp4|webm|ogg), read by the two
-- members of the conversation only. send_voice checks the path, the object, its type against the
-- extension, its size, the length (1 ms – 2 minutes) and the waveform; the table's shape check keeps
-- pictures and recordings apart. The inbox, the push, the export and the deletions (a message, a
-- conversation, an account) know about it: its audio goes into the queue of the sweep.

begin;
select plan(44);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('VOICE', 'media tests', 50);

create or replace function tests.member(p_name text, p_complete boolean default true)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          lower(p_name) || '-' || v_id || '@example.com',
          jsonb_build_object('terms_accepted', true, 'invite_code', 'VOICE', 'name', p_name),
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
create or replace function tests.object(p_name text, p_mime text, p_size bigint default 1234, p_age interval default interval '0')
returns void language sql as $$
  insert into storage.objects (bucket_id, name, metadata, created_at)
  values ('chat-media', p_name, jsonb_build_object('mimetype', p_mime, 'size', p_size), now() - p_age);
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


select tests.member('Vera') as vera_id \gset
select tests.member('Mona') as mona_id \gset
select tests.member('Olga') as olga_id \gset
select tests.connect(:'vera_id', :'mona_id') as conv \gset

select format('%s/%s/%s.m4a', :'conv', :'vera_id', gen_random_uuid()) as m4a \gset
select format('%s/%s/%s.webm', :'conv', :'vera_id', gen_random_uuid()) as webm \gset
select format('%s/%s/%s.ogg', :'conv', :'vera_id', gen_random_uuid()) as ogg \gset
select format('%s/%s/%s.m4a', :'conv', :'mona_id', gen_random_uuid()) as monas \gset
select format('%s/%s/%s.m4a', :'conv', :'vera_id', gen_random_uuid()) as big \gset
select format('%s/%s/%s.m4a', :'conv', :'vera_id', gen_random_uuid()) as wrong_type \gset
select format('%s/%s/%s.jpg', :'conv', :'vera_id', gen_random_uuid()) as bigphoto \gset
select tests.object(:'m4a', 'audio/mp4', 400000);
select tests.object(:'webm', 'audio/webm', 90000);
select tests.object(:'ogg', 'audio/ogg', 90000);
select tests.object(:'monas', 'audio/mp4', 50000);
select tests.object(:'big', 'audio/mp4', 4 * 1024 * 1024);
select tests.object(:'wrong_type', 'audio/webm', 1000);
select tests.object(:'bigphoto', 'image/jpeg', 3 * 1024 * 1024);

-- ------------------------------------------------------------------ bucket

select ok((select allowed_mime_types from storage.buckets where id = 'chat-media') @> array['audio/mp4', 'audio/webm', 'audio/ogg'],
  'the bucket takes AAC in MP4, WebM and Ogg');
select is((select file_size_limit from storage.buckets where id = 'chat-media'), 3145728::bigint, 'up to 3 MB');

-- ------------------------------------------------------------- read, write

select tests.act_as(:'mona_id');
select is(tests.visible(:'m4a'), 1, 'the other member reads the recording');
select is(tests.visible(:'monas'), 1, 'and her own');
reset role;
select tests.act_as(:'olga_id');
select is(tests.visible(:'m4a'), 0, 'a stranger does not');
reset role;

select tests.act_as(:'vera_id');
select lives_ok(
  format($$ insert into storage.objects (bucket_id, name, owner_id, metadata)
            values ('chat-media', %L, auth.uid()::text, '{"mimetype":"audio/mp4"}') $$,
         format('%s/%s/%s.m4a', :'conv', :'vera_id', gen_random_uuid())),
  'she writes a recording into her folder of the conversation');
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name, metadata)
            values ('chat-media', %L, '{"mimetype":"audio/mp4"}') $$,
         format('%s/%s/%s.m4a', :'conv', :'mona_id', gen_random_uuid())),
  '42501', null, 'not into the other member''s folder');
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name, metadata)
            values ('chat-media', %L, '{"mimetype":"audio/mp4"}') $$,
         format('%s/%s/%s.mp3', :'conv', :'vera_id', gen_random_uuid())),
  '42501', null, 'nor under an extension the rules do not make');
reset role;
select tests.act_as(:'olga_id');
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name, metadata)
            values ('chat-media', %L, '{"mimetype":"audio/mp4"}') $$,
         format('%s/%s/%s.m4a', :'conv', :'olga_id', gen_random_uuid())),
  '42501', null, 'a stranger writes nothing into the conversation');
reset role;

-- --------------------------------------------------------------- send_voice

select tests.act_as(:'vera_id');
select gen_random_uuid() as first_client \gset
select is((public.send_voice(:'conv', :'m4a', 12500, array[10, 40, 100, 0]::smallint[], :'first_client')).media_path, :'m4a',
  'she sends her recording');
select is((select row(kind, body, media_kind, media_width, media_height, media_duration_ms, media_peaks)::text
             from public.messages where media_path = :'m4a'),
  row('media', '', 'voice', null::int, null::int, 12500, array[10, 40, 100, 0]::smallint[])::text,
  'a voice message: kind media, empty body, a length and a waveform, no size');
select is((public.send_voice(:'conv', :'m4a', 12500, array[10, 40, 100, 0]::smallint[], :'first_client')).media_path, :'m4a',
  'sending it again (a lost answer) is the same message');
select is((select count(*)::int from public.messages where media_path = :'m4a'), 1, 'once');
select is((public.send_voice(:'conv', :'webm', 119999, null, gen_random_uuid())).media_peaks, null::smallint[],
  'a WebM recording without a waveform');
select is((public.send_voice(:'conv', :'ogg', 1, array[50]::smallint[], gen_random_uuid())).media_duration_ms, 1,
  'an Ogg recording');

select throws_ok(format($$ select public.send_voice(%L, %L, 1000, null, gen_random_uuid()) $$, :'conv', :'monas'),
  'media_path_invalid', 'not the other member''s recording');
select throws_ok(format($$ select public.send_voice(%L, %L, 1000, null, gen_random_uuid()) $$, :'conv', :'m4a'),
  'media_path_invalid', 'nor one already sent');
select throws_ok(
  format($$ select public.send_voice(%L, %L, 1000, null, gen_random_uuid()) $$, :'conv',
         format('%s/%s/%s.m4a', :'conv', :'vera_id', gen_random_uuid())),
  'media_missing', 'nor one that is not there');
select throws_ok(
  format($$ select public.send_voice(%L, %L, 1000, null, gen_random_uuid()) $$, gen_random_uuid(), :'m4a'),
  'media_path_invalid', 'nor one of another conversation');
select throws_ok(format($$ select public.send_voice(%L, %L, 1000, null, gen_random_uuid()) $$, :'conv', :'bigphoto'),
  'media_path_invalid', 'a photo is not a recording');
select throws_ok(format($$ select public.send_voice(%L, %L, 1000, null, gen_random_uuid()) $$, :'conv', :'big'),
  'media_too_large', 'more than 3 MB is too much');
select throws_ok(format($$ select public.send_voice(%L, %L, 1000, null, gen_random_uuid()) $$, :'conv', :'wrong_type'),
  'media_type_invalid', 'the object''s type has to be the extension''s');
select throws_ok(format($$ select public.send_voice(%L, %L, 0, null, gen_random_uuid()) $$, :'conv', :'wrong_type'),
  'media_duration_invalid', 'it has a length ...');
select throws_ok(format($$ select public.send_voice(%L, %L, 120001, null, gen_random_uuid()) $$, :'conv', :'wrong_type'),
  'media_duration_invalid', '... of two minutes at most');
select throws_ok(format($$ select public.send_voice(%L, %L, 1000, array[101]::smallint[], gen_random_uuid()) $$, :'conv', :'wrong_type'),
  'media_peaks_invalid', 'a waveform value is 0 – 100');
select throws_ok(
  format($$ select public.send_voice(%L, %L, 1000, %L::smallint[], gen_random_uuid()) $$, :'conv', :'wrong_type',
         (select array_agg(1)::text from generate_series(1, 49))),
  'media_peaks_invalid', 'and a waveform has 48 values at most');
reset role;

select tests.act_as(:'olga_id');
select throws_ok(format($$ select public.send_voice(%L, %L, 1000, null, gen_random_uuid()) $$, :'conv', :'m4a'),
  'media_path_invalid', 'a stranger cannot post it');
reset role;

-- photos keep their 2 MB (the bucket's 3 MB is for recordings)
select tests.act_as(:'vera_id');
select throws_ok(format($$ select public.send_media(%L, 'image', %L, 10, 10, gen_random_uuid()) $$, :'conv', :'bigphoto'),
  'media_too_large', 'a photo of 3 MB is refused');
reset role;

-- ------------------------------------------------------------ the table's shape

select throws_ok(
  format($$ insert into public.messages (conversation_id, sender_id, kind, body, media_kind, media_path, media_width, media_height, media_duration_ms)
            values (%L, %L, 'media', '', 'voice', %L, 10, 10, 1000) $$, :'conv', :'vera_id',
         format('%s/%s/%s.m4a', :'conv', :'vera_id', gen_random_uuid())),
  '23514', null, 'a recording has no picture size');
select throws_ok(
  format($$ insert into public.messages (conversation_id, sender_id, kind, body, media_kind, media_path, media_duration_ms)
            values (%L, %L, 'media', '', 'voice', %L, 120001) $$, :'conv', :'vera_id',
         format('%s/%s/%s.m4a', :'conv', :'vera_id', gen_random_uuid())),
  '23514', null, 'the table refuses more than two minutes too');
select throws_ok(
  format($$ insert into public.messages (conversation_id, sender_id, kind, body, media_kind, media_path, media_width, media_height, media_duration_ms)
            values (%L, %L, 'media', '', 'image', %L, 10, 10, 1000) $$, :'conv', :'vera_id',
         format('%s/%s/%s.jpg', :'conv', :'vera_id', gen_random_uuid())),
  '23514', null, 'a picture has no length');
select throws_ok(
  format($$ insert into public.messages (conversation_id, sender_id, kind, body, media_peaks)
            values (%L, %L, 'text', 'hi', array[1]::smallint[]) $$, :'conv', :'vera_id'),
  '23514', null, 'a text has no waveform');

-- ------------------------------------------------------------ inbox, push

select tests.act_as(:'mona_id');
select results_eq(
  format($$ select e ->> 'last_kind', e ->> 'last_media_kind', e ->> 'last_body'
             from jsonb_array_elements(public.inbox() -> 'conversations') e
            where e ->> 'conversation_id' = %L $$, :'conv'),
  $$ values ('media'::text, 'voice'::text, null::text) $$,
  'the inbox says the last message was a voice message, with no body');
reset role;

insert into public.push_events (recipient, kind, actor, conversation_id, media)
  values (:'mona_id', 'message', :'vera_id', :'conv', 'voice') returning id as ev \gset
select is(public.push_delivery(:'ev') ->> 'media', 'voice', 'the push function learns it was a voice message');
select throws_ok(
  format($$ insert into public.push_events (recipient, kind, actor, conversation_id, media)
            values (%L, 'message', %L, %L, 'audio') $$, :'mona_id', :'vera_id', :'conv'),
  '23514', null, 'and nothing else');

-- ---------------------------------------------- blocks, export, my objects

insert into public.blocks (blocker_id, blocked_id) values (:'mona_id', :'vera_id');
select tests.act_as(:'mona_id');
select is(tests.visible(:'m4a'), 0, 'after a block the recording is gone for her');
reset role;
delete from public.blocks where blocker_id = :'mona_id';

select tests.act_as(:'vera_id');
select results_eq(
  format($$ select m -> 'media' ->> 'kind', m -> 'media' ->> 'path', m -> 'media' ->> 'duration_ms', m -> 'media' -> 'peaks'
             from jsonb_array_elements(public.export_my_data() -> 'conversations') c,
                  jsonb_array_elements(c -> 'messages') m
            where m -> 'media' ->> 'path' = %L $$, :'m4a'),
  format($$ values ('voice'::text, %L::text, '12500'::text, '[10, 40, 100, 0]'::jsonb) $$, :'m4a'),
  'her export lists the voice message with its path, length and waveform');
select ok((select count(*)::int from public.my_chat_media() n where n like '%.m4a') >= 2,
  'my_chat_media names her recordings for the account deletion');
reset role;

-- ------------------------------------------------- the sweep, deleting her

-- A recording nobody sent, older than the grace: the sweep names it, never one a message points at.
select format('%s/%s/%s.m4a', :'conv', :'vera_id', gen_random_uuid()) as orphan \gset
select tests.object(:'orphan', 'audio/mp4', 1000, interval '3 days');
select ok(:'orphan' = any (public.chat_media_sweep_batch(100000)), 'an unsent recording is swept after the grace');
select ok(not (:'m4a' = any (public.chat_media_sweep_batch(100000))), 'a sent one never');

delete from auth.users where id = :'vera_id';
select is((select count(*)::int from public.messages where conversation_id = :'conv' and media_kind = 'voice'
             and media_path is null and sender_id is null), 3,
  'her recordings leave the conversation with her: the messages stay, anonymised, without audio');
select ok(:'m4a' = any (public.chat_media_sweep_batch(100000)), 'and the audio is queued for the sweep');

-- A conversation that goes takes its recordings along (queue, not kept).
select tests.member('Nele') as nele_id \gset
select tests.connect(:'mona_id', :'nele_id') as conv2 \gset
select format('%s/%s/%s.webm', :'conv2', :'mona_id', gen_random_uuid()) as monas2 \gset
select tests.object(:'monas2', 'audio/webm', 5000);
select tests.act_as(:'mona_id');
select is((public.send_voice(:'conv2', :'monas2', 3000, null, gen_random_uuid())).media_kind, 'voice', 'Mona sends one to Nele');
reset role;
delete from public.conversations where id = :'conv2';
select ok(:'monas2' = any (public.chat_media_sweep_batch(100000)), 'the conversation is deleted: its recording is queued');

select * from finish();
rollback;
