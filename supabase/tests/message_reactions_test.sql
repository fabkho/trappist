-- Reactions on messages:
--   supabase test db
--
-- The six emoji only, one per member and message (another replaces it, a
-- delete takes it back); the two members of the conversation read them,
-- nobody else; only her own, only while she may still write (not across a
-- block, not banned, not on a system line); live as message.reaction to both,
-- never a push; gone with the message and with her account; in her export.

begin;
select plan(29);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('REACT', 'reaction tests', 50);

create or replace function tests.member(p_name text)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          lower(p_name) || '-' || v_id || '@example.com',
          jsonb_build_object('terms_accepted', true, 'invite_code', 'REACT', 'name', p_name),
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

-- How many reactions on a message the caller reads.
create or replace function tests.seen(p_message uuid)
returns integer language sql security invoker as $$
  select count(*)::int from public.message_reactions where message_id = p_message;
$$;

create or replace function tests.events(p_member uuid, p_message uuid)
returns integer language sql as $$
  select count(*)::int from realtime.messages
   where topic = public.member_topic(p_member) and event = 'message.reaction'
     and payload ->> 'message_id' = p_message::text;
$$;

grant usage on schema tests to authenticated;
grant execute on all functions in schema tests to authenticated;

select tests.member('Lena') as lena_id \gset
select tests.member('Mia')  as mia_id \gset
select tests.member('Olga') as olga_id \gset
select tests.connect(:'lena_id', :'mia_id') as conv \gset

select tests.act_as(:'lena_id');
select (public.send_message(:'conv', 'Hast du Middlemarch schon fertig?', gen_random_uuid())).id as m1 \gset
reset role;
select id as sys from public.messages where conversation_id = :'conv' and kind = 'system' \gset
select count(*)::int as pushes from public.push_events \gset

-- ------------------------------------------------------------------ react

select tests.act_as(:'mia_id');
select lives_ok(
  format($$ insert into public.message_reactions (message_id, account_id, emoji) values (%L, auth.uid(), '📚') $$, :'m1'),
  'Mia reacts to Lena''s message');
select is((select emoji from public.message_reactions where message_id = :'m1' and account_id = :'mia_id'), '📚',
  'and reads her reaction');
select throws_ok(
  format($$ insert into public.message_reactions (message_id, account_id, emoji) values (%L, auth.uid(), '❤️') $$, :'m1'),
  '23505', null, 'one reaction per member and message');
select lives_ok(
  format($$ update public.message_reactions set emoji = '❤️' where message_id = %L and account_id = auth.uid() $$, :'m1'),
  'another emoji replaces hers');
select lives_ok(
  format($$ insert into public.message_reactions (message_id, account_id, emoji) values (%L, auth.uid(), '🔥')
            on conflict (message_id, account_id) do update set emoji = excluded.emoji $$, :'m1'),
  'an upsert replaces it too (what the app sends)');
select is((select emoji from public.message_reactions where message_id = :'m1' and account_id = :'mia_id'), '🔥',
  'one row, the newest emoji');
select throws_ok(
  format($$ insert into public.message_reactions (message_id, account_id, emoji) values (%L, %L, '😂') $$, :'m1', :'lena_id'),
  '42501', null, 'never in another member''s name');
select throws_ok(
  format($$ update public.message_reactions set emoji = '👍' where message_id = %L and account_id = auth.uid() $$, :'m1'),
  '23514', null, 'only the six emoji');
select throws_ok(
  format($$ insert into public.message_reactions (message_id, account_id, emoji) values (%L, auth.uid(), '😮') $$, :'sys'),
  '42501', null, 'not on a system line');
select throws_ok(
  format($$ insert into public.message_reactions (message_id, account_id, emoji, created_at)
            values (%L, auth.uid(), '😮', now() - interval '1 year') $$, :'m1'),
  '42501', null, 'the time is the database''s');
reset role;

select tests.act_as(:'lena_id');
select lives_ok(
  format($$ insert into public.message_reactions (message_id, account_id, emoji) values (%L, auth.uid(), '🔥') $$, :'m1'),
  'Lena reacts to her own message too');
select is(tests.seen(:'m1'), 2, 'and sees both reactions');
select lives_ok(
  format($$ delete from public.message_reactions where message_id = %L and account_id = %L $$, :'m1', :'mia_id'),
  'deleting Mia''s does nothing');
select is(tests.seen(:'m1'), 2, 'Mia''s stays');
reset role;

select tests.act_as(:'olga_id');
select is(tests.seen(:'m1'), 0, 'a stranger reads none');
select throws_ok(
  format($$ insert into public.message_reactions (message_id, account_id, emoji) values (%L, auth.uid(), '😢') $$, :'m1'),
  '42501', null, 'and reacts to nothing');
reset role;

-- ------------------------------------------------------------------- live

select is(tests.events(:'mia_id', :'m1'), 4, 'every change reaches Mia (her three, Lena''s; nothing for the refused)');
select is(tests.events(:'lena_id', :'m1'), 4, 'and Lena');
select is(
  (select array_agg(payload ->> 'emoji' order by payload ->> 'emoji') from realtime.messages
    where topic = public.member_topic(:'lena_id') and event = 'message.reaction'
      and payload ->> 'account_id' = :'mia_id'),
  (select array_agg(e order by e) from unnest(array['📚', '❤️', '🔥']) e), 'with the emoji of each change');
select is((select count(*)::int from realtime.messages where event = 'message.reaction'
             and payload ->> 'message_id' = :'m1' and topic = public.member_topic(:'olga_id')), 0, 'nobody else');
select is((select count(*)::int from public.push_events), :pushes, 'no push for a reaction');

select tests.act_as(:'lena_id');
delete from public.message_reactions where message_id = :'m1' and account_id = auth.uid();
reset role;
select is(
  (select count(*)::int from realtime.messages
    where topic = public.member_topic(:'mia_id') and event = 'message.reaction'
      and payload ->> 'account_id' = :'lena_id' and payload -> 'emoji' = 'null'::jsonb),
  1, 'taking it back sends no emoji');

-- ---------------------------------------------------------- blocks, bans

insert into public.blocks (blocker_id, blocked_id) values (:'mia_id', :'lena_id');
select tests.act_as(:'lena_id');
select is(tests.seen(:'m1'), 0, 'across a block the reactions are gone');
select throws_ok(
  format($$ insert into public.message_reactions (message_id, account_id, emoji) values (%L, auth.uid(), '😮') $$, :'m1'),
  '42501', null, 'and nothing new');
reset role;
delete from public.blocks where blocker_id = :'mia_id';

select set_config('request.jwt.claims', '', true);
update public.accounts set banned_at = now() where id = :'lena_id';
select tests.act_as(:'lena_id');
select throws_ok(
  format($$ insert into public.message_reactions (message_id, account_id, emoji) values (%L, auth.uid(), '😮') $$, :'m1'),
  '42501', null, 'a banned member reacts to nothing');
reset role;
select set_config('request.jwt.claims', '', true);
update public.accounts set banned_at = null where id = :'lena_id';

-- --------------------------------------------------------- export, delete

select tests.act_as(:'mia_id');
select results_eq(
  $$ select r ->> 'emoji', (r ->> 'message_from_me')::boolean, r ->> 'conversation_id'
       from jsonb_array_elements(public.export_my_data() -> 'reactions') r $$,
  format($$ values ('🔥'::text, false, %L::text) $$, :'conv'),
  'her export lists her reaction and the message it is on');
reset role;

delete from auth.users where id = :'mia_id';
select is((select count(*)::int from public.message_reactions where account_id = :'mia_id'), 0,
  'her reactions go with her account');

select tests.act_as(:'lena_id');
select throws_ok(
  format($$ insert into public.message_reactions (message_id, account_id, emoji) values (%L, auth.uid(), '😂') $$, :'m1'),
  '42501', null, 'once Mia left, the conversation is read-only: no new reaction');
reset role;
insert into public.message_reactions (message_id, account_id, emoji) values (:'m1', :'lena_id', '😂');
delete from public.messages where id = :'m1';
select is((select count(*)::int from public.message_reactions where message_id = :'m1'), 0,
  'reactions go with their message');

select * from finish();
rollback;
