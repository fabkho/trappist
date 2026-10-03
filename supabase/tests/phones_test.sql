-- Sharing a phone number (#17):
--   supabase test db
--
-- As real members: the number is stored privately (nobody reads the table,
-- not even its owner, who reads hers through own_phone()), normalised, and
-- never comes out of profiles, map_members(), member_profile(), the inbox or
-- any public column; it reaches another member only as a phone_share message
-- in the one conversation she shared it into, as it was at that moment.

begin;
select plan(32);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('PHONES', 'phone tests', 50);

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

insert into public.weekends (id, title, starts_on, ends_on, location)
  values ('ffffffff-0000-4000-8000-000000000001', 'Telefonwochenende', '2026-05-01', '2026-05-03', 'Eifel');

create or replace function tests.member(p_name text)
returns uuid language plpgsql as $$
declare v_id uuid;
begin
  v_id := tests.signup(lower(p_name) || '-' || gen_random_uuid() || '@example.com',
                       jsonb_build_object('name', p_name, 'invite_code', 'PHONES'));
  update public.profiles
     set birth_date = '1985-06-15', city = 'Leipzig', lat = 51.3397, lng = 12.3731, genres = array['lyrik']
   where id = v_id;
  insert into public.profile_weekends (profile_id, weekend_id)
    values (v_id, 'ffffffff-0000-4000-8000-000000000001');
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

select tests.member('Ana')  as ana_id \gset
select tests.member('Bea')  as bea_id \gset
select tests.member('Cleo') as cleo_id \gset
select tests.member('Dora') as dora_id \gset
grant usage on schema tests to authenticated;

select tests.connect(:'ana_id', :'bea_id') as ab_conv \gset
select tests.connect(:'ana_id', :'dora_id') as ad_conv \gset

-- ------------------------------------------------------------------ storing

select tests.act_as(:'ana_id');

select is(public.own_phone(), null, 'nothing stored to begin with');
select is(public.set_phone('0151 2345 6789'), '+4915123456789', 'a German mobile number, stored as +49…');
select is(public.own_phone(), '+4915123456789', 'she reads it back');
select is(public.set_phone('+49 (0)30 / 123 45-67'), '+49301234567', 'with (0), slashes and dashes too');
select is(public.set_phone('0043 664 1234567'), '+436641234567', 'and an Austrian one with 00');
select throws_ok($$ select public.set_phone('12345') $$, '23514', 'phone_invalid', 'too short is no number');
select throws_ok($$ select public.set_phone('Ruf mich an') $$, '23514', 'phone_invalid', 'nor are words');
select is(public.own_phone(), '+436641234567', 'a refused number leaves the stored one');
select is(public.set_phone('0151 2345 6789'), '+4915123456789', 'back to her mobile');

select throws_ok($$ select * from public.member_phones $$, '42501', null,
  'not even the owner reads the table directly');
select throws_ok(
  format($$ insert into public.member_phones (profile_id, phone) values (%L, '+491511111111') $$, :'ana_id'),
  '42501', null, 'nor writes it');

-- --------------------------------------------- never through a profile query

select tests.act_as(:'bea_id');

select is(public.own_phone(), null, 'Bea''s own_phone is hers (none), never Ana''s');
select throws_ok($$ select * from public.member_phones $$, '42501', null, 'Bea cannot read the table');
select is((select count(*)::int from public.profiles p
            where concat_ws(' ', p.name, p.city, p.bio, p.genre_other, p.avatar_path, p.wizard_step)
                  like '%15123456789%'), 0,
  'no profile row carries the number');
select is((select count(*)::int from public.map_members() m where m::text like '%15123456789%'), 0,
  'nor does the map');
select is((select count(*)::int from public.member_profile(:'ana_id') m where m::text like '%15123456789%'), 0,
  'nor Ana''s profile sheet');
select ok(public.inbox()::text not like '%15123456789%', 'nor Bea''s inbox');

reset role;
select is(
  (select count(*)::int from information_schema.columns
    where table_schema = 'public' and column_name ilike '%phone%' and table_name <> 'member_phones'),
  0, 'no public table or view has a phone column but member_phones');

-- ------------------------------------------------------------------ sharing

select tests.act_as(:'bea_id');
select throws_ok(format($$ select public.share_phone(%L, gen_random_uuid()) $$, :'ab_conv'),
  '23514', 'phone_missing', 'Bea has none stored: she is told to add it first');

select tests.act_as(:'cleo_id');
select public.set_phone('0170 9999999');
select throws_ok(format($$ select public.share_phone(%L, gen_random_uuid()) $$, :'ab_conv'),
  '23514', 'message_conversation_unavailable', 'Cleo cannot share into Ana and Bea''s conversation');

select tests.act_as(:'ana_id');
select public.share_phone(:'ab_conv', 'dddddddd-1111-4000-8000-000000000001') as share1 \gset
select is((select row(kind, body)::text from public.messages where id = (:'share1'::public.messages).id),
  row('phone_share', '+4915123456789')::text, 'Ana shares with Bea: a phone_share carrying her number');
select is((public.share_phone(:'ab_conv', 'dddddddd-1111-4000-8000-000000000001')).id, (:'share1'::public.messages).id,
  'the same client_id again is the same share');
select is((select count(*)::int from public.messages where conversation_id = :'ad_conv' and kind = 'phone_share'), 0,
  'only into that conversation: Dora gets nothing');
select is((select row(e ->> 'last_kind', e ->> 'last_body')::text
             from jsonb_array_elements(public.inbox() -> 'conversations') e
            where e ->> 'conversation_id' = :'ab_conv'),
  row('phone_share', null)::text, 'the inbox says a number was shared, without the number');

select tests.act_as(:'bea_id');
select is((select body from public.conversation_messages(:'ab_conv') where kind = 'phone_share'), '+4915123456789',
  'Bea reads it in the conversation');

select tests.act_as(:'cleo_id');
select is((select count(*)::int from public.messages where body = '+4915123456789'), 0,
  'Cleo, not part of it, reads nothing');

select tests.act_as(:'ana_id');
select public.set_phone('030 1234567');
select is((select body from public.messages where id = (:'share1'::public.messages).id), '+4915123456789',
  'a snapshot: changing her number later leaves the shared one as it was');
select is((public.share_phone(:'ab_conv', gen_random_uuid())).body, '+49301234567',
  'sharing again shares the new one');
select is(public.set_phone(''), null, 'blank removes the stored number');
select throws_ok(format($$ select public.share_phone(%L, gen_random_uuid()) $$, :'ab_conv'),
  '23514', 'phone_missing', 'then there is nothing to share');

-- The broadcast carrying the share went to the two of them only.
reset role;
select is((select count(*)::int from realtime.messages
            where payload ->> 'conversation_id' in (:'ab_conv', :'ad_conv')
              and payload::text like '%15123456789%'
              and topic not in (public.member_topic(:'ana_id'), public.member_topic(:'bea_id'))), 0,
  'the live event with the number reaches Ana''s and Bea''s channels only');
select is((select count(*)::int from realtime.messages
            where payload ->> 'id' = (:'share1'::public.messages).id::text
              and topic = public.member_topic(:'bea_id') and event = 'message.new'), 1,
  'and it does reach Bea''s');

select * from finish();
rollback;
