-- Answering one message (owner's round r10):
--   supabase test db
--
-- A message may answer another one of the same conversation (messages.reply_to,
-- on delete set null). The reply is refused when the message it quotes is not
-- in that conversation (or not there at all), whatever she sends — a text, a
-- picture, a GIF, a recording; the quote is in the row the page and the realtime
-- payload carry; the export lists it; the pointer of a reply whose original was
-- deleted is gone, the reply itself stays.

begin;
select plan(26);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('REPLY', 'reply tests', 50);

create or replace function tests.signup(p_email text, p_name text)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          p_email, jsonb_build_object('terms_accepted', true, 'invite_code', 'REPLY', 'name', p_name),
          now(), now(), now());
  return v_id;
end;
$$;

create or replace function tests.member(p_name text)
returns uuid language plpgsql as $$
declare v_id uuid;
begin
  v_id := tests.signup(lower(p_name) || '-' || gen_random_uuid() || '@example.com', p_name);
  update public.profiles
     set birth_date = '1985-06-15', city = 'Leipzig', lat = 51.3397, lng = 12.3731, genres = array['lyrik'],
         completed_at = now()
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

grant usage on schema tests to authenticated;
grant execute on all functions in schema tests to authenticated;

select tests.member('Ana')  as ana_id \gset
select tests.member('Bea')  as bea_id \gset
select tests.member('Cleo') as cleo_id \gset
select tests.member('Dora') as dora_id \gset
select tests.connect(:'ana_id', :'bea_id') as ab_conv \gset
select tests.connect(:'cleo_id', :'dora_id') as cd_conv \gset
-- As the database: a member cannot even read a message of a conversation she is not in.
select (select id from public.messages where conversation_id = :'cd_conv' and kind = 'system') as cd_line \gset

select format('%s/%s/%s.jpg', :'cd_conv', :'cleo_id', gen_random_uuid()) as cd_photo \gset
select format('%s/%s/%s.jpg', :'ab_conv', :'ana_id', gen_random_uuid()) as ab_photo \gset
select format('%s/%s/%s.jpg', :'ab_conv', :'ana_id', gen_random_uuid()) as ab_photo2 \gset
select format('%s/%s/%s.m4a', :'ab_conv', :'ana_id', gen_random_uuid()) as ab_voice \gset
select tests.object(:'cd_photo', 'image/jpeg');
select tests.object(:'ab_photo', 'image/jpeg');
select tests.object(:'ab_photo2', 'image/jpeg');
select tests.object(:'ab_voice', 'audio/mp4');

-- -------------------------------------------------------------- the shape

select ok(to_regprocedure('public.send_message(uuid, text, uuid, uuid, uuid, boolean)') is not null,
  'send_message takes the message it answers');
select ok(to_regprocedure('public.send_media(uuid, text, text, integer, integer, uuid, uuid, uuid, boolean)') is not null,
  'send_media too');
select ok(to_regprocedure('public.send_gif(uuid, text, integer, integer, uuid, uuid, uuid, boolean)') is not null,
  'send_gif too');
select ok(to_regprocedure('public.send_voice(uuid, text, integer, smallint[], uuid, uuid, uuid)') is not null,
  'send_voice too');
select ok(not has_function_privilege('authenticated',
    'public.post_message(uuid, text, text, uuid, text, text, integer, integer, text, integer, smallint[], uuid, jsonb, uuid, boolean)', 'execute'),
  'and nobody reaches the shared insert around them');
select is((select is_nullable from information_schema.columns
            where table_schema = 'public' and table_name = 'messages' and column_name = 'reply_to'),
  'YES', 'reply_to is there and may be empty');
select is((select pg_get_constraintdef(oid) from pg_constraint where conname = 'messages_reply_to_fkey'),
  'FOREIGN KEY (reply_to) REFERENCES messages(id) ON DELETE SET NULL',
  'and lets go of a message that is deleted');

-- ----------------------------------------------------------- an answer

select tests.act_as(:'ana_id');
select (public.send_message(:'ab_conv', 'Hallo Bea!', gen_random_uuid())).id as ana_text \gset

select tests.act_as(:'bea_id');
select (public.send_message(:'ab_conv', 'Schön, dass du da bist', gen_random_uuid(), :'ana_text')).id as bea_reply \gset
select is((select reply_to from public.messages where id = :'bea_reply'), :'ana_text'::uuid,
  'Bea answers Ana''s message: the row points at it');
select is((select body from public.messages where id = :'bea_reply'), 'Schön, dass du da bist',
  'and keeps what she wrote');

select tests.act_as(:'ana_id');
select (public.send_message(:'ab_conv', 'Ich antworte mir selbst', gen_random_uuid(), :'ana_text')).id as own_reply \gset
select is((select reply_to from public.messages where id = :'own_reply'), :'ana_text'::uuid,
  'she may answer her own message as well');

-- The page carries the quote: the newest first, its second line the own reply.
select is(
  (select array_agg(m.reply_to order by m.created_at desc, m.id desc)
     from public.conversation_messages(:'ab_conv') m),
  array[:'ana_text'::uuid, :'ana_text'::uuid, null, null],
  'the page hands the quote on to the client: the two answers quote it, the message and the system line do not');
select is((select reply_to from public.conversation_messages(:'ab_conv') limit 1), :'ana_text'::uuid,
  'the newest line of the page is Ana''s answer');

-- The picture, the recording and the GIF may answer too.
select is((public.send_media(:'ab_conv', 'image', :'ab_photo', 1200, 900, gen_random_uuid(), :'ana_text')).reply_to,
  :'ana_text'::uuid, 'a photo answers as well');
select is((public.send_voice(:'ab_conv', :'ab_voice', 12500, array[10, 40, 100]::smallint[], gen_random_uuid(), :'ana_text')).reply_to,
  :'ana_text'::uuid, 'a voice message too');
select is((public.send_gif(:'ab_conv', 'https://static.klipy.com/ii/abc.gif', 200, 150, gen_random_uuid(), :'ana_text')).reply_to,
  :'ana_text'::uuid, 'and a GIF');
select is((public.send_message(:'ab_conv', 'Ohne Zitat', gen_random_uuid())).reply_to, null::uuid,
  'without one the column stays empty');

-- ------------------------------------------------------- what is refused

select throws_ok(
  format($$ select public.send_message(%L, 'Fremd', gen_random_uuid(), %L) $$, :'ab_conv', :'cd_line'),
  '23514', 'message_reply_unavailable',
  'a message of another conversation cannot be answered');

select throws_ok(
  format($$ select public.send_message(%L, 'Niemand', gen_random_uuid(), %L) $$, :'ab_conv', gen_random_uuid()),
  '23514', 'message_reply_unavailable', 'nor one that does not exist');

select throws_ok(
  format($$ select public.send_media(%L, 'image', %L, 1200, 900, gen_random_uuid(), %L) $$, :'ab_conv', :'ab_photo2',
         :'cd_line'),
  '23514', 'message_reply_unavailable', 'a picture answers only inside its conversation');

select tests.act_as(:'cleo_id');
select throws_ok(
  format($$ select public.send_message(%L, 'Hallo?', gen_random_uuid(), %L) $$, :'ab_conv', :'ana_text'),
  '23514', 'message_conversation_unavailable',
  'and nobody answers in a conversation she is not part of');

-- The retry of a lost answer is the same row, before any rule: the second try
-- with the same client_id comes back even though the quote is not checked again.
select tests.act_as(:'ana_id');
select is((public.send_message(:'ab_conv', 'Ich antworte mir selbst',
                               (select client_id from public.messages where id = :'own_reply'), :'ana_text')).id,
  :'own_reply'::uuid, 'the same client_id again is the same message, quote and all');

-- --------------------------------------------------- the original is deleted

reset role;
delete from public.messages where id = :'ana_text';
select tests.act_as(:'bea_id');
select is((select reply_to from public.messages where id = :'bea_reply'), null::uuid,
  'the original deleted: the answer keeps no pointer (on delete set null)');
select is((select body from public.messages where id = :'bea_reply'), 'Schön, dass du da bist',
  'the answer itself stays');

-- A message never answers itself.
reset role;
select throws_ok(
  format($$ update public.messages set reply_to = id where id = %L $$, :'bea_reply'),
  '23514', null, 'a message cannot answer itself');

-- ------------------------------------------------------------------ export

select tests.act_as(:'bea_id');
select is(jsonb_path_query_first(public.export_my_data(),
           '$.conversations[*].messages[*] ? (@.body == "Schön, dass du da bist")') -> 'reply_to',
  'null'::jsonb, 'the export carries the quote of an answer (null: the original is gone)');

reset role;
update public.messages set reply_to = null where id = :'bea_reply';
delete from public.messages where id = :'ana_text';
select tests.act_as(:'ana_id');
select (public.send_message(:'ab_conv', 'Hallo Bea!', gen_random_uuid())).id as again \gset
select tests.act_as(:'bea_id');
select (public.send_message(:'ab_conv', 'Hallo!', gen_random_uuid(), :'again')).id as answer \gset
select is(jsonb_path_query_first(public.export_my_data(),
           '$.conversations[*].messages[*] ? (@.body == "Hallo!")') -> 'reply_to',
  to_jsonb(:'again'::uuid), 'and the id of the message it answers');

select * from finish();
rollback;
