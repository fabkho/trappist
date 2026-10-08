-- GIFs from KLIPY in the chat (#68):
--   supabase test db
--
-- send_gif posts a GIF as KLIPY's address, only on KLIPY's media hosts, once per client id,
-- only into a conversation she may write into; the picture rows keep their shape (a path or a
-- url, never both); the export lists the url; the function `gifs`' two checks are gone.

begin;
select plan(18);

create schema if not exists tests;

insert into public.invite_codes (code, label, max_uses) values ('KLIPYT', 'klipy tests', 50);

create or replace function tests.member(p_name text)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          lower(p_name) || '-' || v_id || '@example.com',
          jsonb_build_object('terms_accepted', true, 'invite_code', 'KLIPYT', 'name', p_name),
          now(), now(), now());
  update public.profiles
     set birth_date = '1985-06-15', city = 'Leipzig', lat = 51.3397, lng = 12.3731, genres = array['lyrik']
   where id = v_id;
  insert into public.books (profile_id, kind, position, title) values (v_id, 'top', 1, 'Emma');
  update public.profiles set completed_at = now() where id = v_id;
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

grant usage on schema tests to authenticated;
grant execute on all functions in schema tests to authenticated;

select tests.member('Lena') as lena_id \gset
select tests.member('Mia')  as mia_id \gset
select tests.member('Olga') as olga_id \gset
select tests.connect(:'lena_id', :'mia_id') as conv \gset
select 'https://static.klipy.com/ii/d7aec6f6f171607374b2065c836f92f4/96/d3/0VJvNcfA.webp' as url \gset
select gen_random_uuid() as cid \gset

-- ---------------------------------------------------------------- send_gif

select tests.act_as(:'lena_id');
select lives_ok(format($$ select public.send_gif(%L, %L, 498, 278, %L) $$, :'conv', :'url', :'cid'),
  'she posts a GIF from KLIPY');
select results_eq(
  format($$ select kind, media_kind, media_url, media_path, media_width, media_height, body
              from public.messages where client_id = %L $$, :'cid'),
  format($$ values ('media'::text, 'gif'::text, %L::text, null::text, 498, 278, ''::text) $$, :'url'),
  'it is a media message holding KLIPY''s address, no path');
select is((select id from public.send_gif(:'conv', :'url', 498, 278, :'cid')),
  (select id from public.messages where client_id = :'cid'),
  'a retry with the same client id is the same message');
select is((select count(*)::int from public.messages where conversation_id = :'conv' and kind = 'media'), 1,
  'and not a second one');
select throws_ok(format($$ select public.send_gif(%L, %L, 498, 278, gen_random_uuid()) $$, :'conv',
    'https://media.giphy.com/media/abc/200w.webp'),
  'media_url_invalid', 'GIPHY''s hosts are not accepted any more');
select throws_ok(format($$ select public.send_gif(%L, %L, 498, 278, gen_random_uuid()) $$, :'conv',
    'https://static.klipy.com.evil.example/x.webp'),
  'media_url_invalid', 'nor a look-alike host');
select throws_ok(format($$ select public.send_gif(%L, %L, 498, 278, gen_random_uuid()) $$, :'conv',
    'http://static.klipy.com/x.webp'),
  'media_url_invalid', 'nor plain http');
select throws_ok(format($$ select public.send_gif(%L, %L, 498, 278, gen_random_uuid()) $$, :'conv',
    'https://evil.example/static.klipy.com/x.webp'),
  'media_url_invalid', 'nor KLIPY''s name in somebody else''s path');
select throws_ok(format($$ select public.send_gif(%L, %L, 498, 278, gen_random_uuid()) $$, :'conv',
    'https://static.klipy.com/x y.webp'),
  'media_url_invalid', 'nor an address with a space');
select throws_ok(format($$ select public.send_gif(%L, %L, 0, 278, gen_random_uuid()) $$, :'conv', :'url'),
  'media_size_invalid', 'with a size');
select throws_ok(format($$ select public.send_gif(%L, %L, 498, 278, %L) $$, gen_random_uuid(), :'url', :'cid'),
  'message_client_id_reused', 'a client id is one message');
reset role;

select tests.act_as(:'olga_id');
select throws_ok(format($$ select public.send_gif(%L, %L, 498, 278, gen_random_uuid()) $$, :'conv', :'url'),
  'message_conversation_unavailable', 'a stranger cannot post into it');
reset role;

-- ------------------------------------------------------------ table shape

select throws_ok(
  format($$ update public.messages set media_path = 'x/y/z.gif' where client_id = %L $$, :'cid'),
  '23514', null, 'a message holds a path or a url, never both');
select throws_ok(
  format($$ insert into public.messages (conversation_id, sender_id, kind, body, media_kind, media_url, media_width, media_height)
            values (%L, %L, 'media', '', 'image', %L, 10, 10) $$, :'conv', :'lena_id', :'url'),
  '23514', null, 'a url is a GIF''s, not a photo''s');

-- ----------------------------------------------- the other member, export

select tests.act_as(:'mia_id');
select is((select media_url from public.conversation_messages(:'conv') where client_id = :'cid'), :'url',
  'the other member gets the address with the message');
reset role;

select tests.act_as(:'lena_id');
select is((select m -> 'media' ->> 'url'
             from jsonb_array_elements(public.export_my_data() -> 'conversations') c,
                  jsonb_array_elements(c -> 'messages') m
            where m -> 'media' ->> 'kind' = 'gif'), :'url',
  'her export lists the GIF''s address');
reset role;

-- ------------------------------------------------------------ deleting her

delete from auth.users where id = :'lena_id';
select is((select media_url from public.messages where client_id = :'cid'), :'url',
  'the address names no member: the GIF stays in the conversation, anonymised');
select is((select sender_id from public.messages where client_id = :'cid'), null::uuid, 'as hers, signed as a deleted member');

select * from finish();
rollback;
