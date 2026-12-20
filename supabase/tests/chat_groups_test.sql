-- Group chats, the core (docs/plans/groups.md, package G1):
--   supabase test db
--
-- A group is a conversation of kind group with a membership table. Made by hand from the caller's own connections
-- (2–29 others, a name, hidden admins cannot be added, 10 a day, idempotent on the client id); two roles, as many admins as
-- the group likes, the last admin cannot be taken back or step down; the last admin leaving makes the longest member
-- admin, nobody left deletes the group; add, remove, leave, rename; at most 30 under a lock; a later joiner reads
-- from her joining on (since_join) or everything (all); a member who left or was removed reads nothing; a block
-- inside a group hides the pair from each other (messages, reactions, system lines, the member list, quotes) and
-- nobody else; a banned member vanishes; reactions are written under RLS and read through conversation_reactions;
-- the private bucket follows the same window; mark_read moves a cursor; no phone number goes into a group; the
-- live fan-out and the push skip a group until G2/G5. The 1:1 suites stay green unchanged.

begin;
select plan(321);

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

-- Her claims without her role: the raw tables stay readable, the functions see her as the caller.
create or replace function tests.claims(p_id uuid)
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
end;
$$;

-- A group by hand, made as the creator and backdated by two days (the group and her rows of the daily log), so the
-- daily limits count only what a test wants.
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

-- What the caller reads of a conversation, oldest first: the words, a system line as [key].
create or replace function tests.thread(p_conv uuid)
returns text language sql as $$
  select coalesce(string_agg(case when m.kind = 'system' then '[' || m.body || ']'
                                  when m.kind = 'media' then '<' || m.media_kind || '>'
                                  else m.body end, ' | ' order by m.created_at, m.id), '')
    from public.conversation_messages(p_conv, null, 200) m;
$$;

-- The system lines of a conversation, oldest first, with who and whom: key:actor>subject.
create or replace function tests.lines(p_conv uuid)
returns text language sql as $$
  select coalesce(string_agg(m.body || coalesce(':' || a.name, '') || coalesce('>' || s.name, ''), ' ' order by m.created_at, m.id), '')
    from public.messages m
    left join public.profiles a on a.id = m.actor_id
    left join public.profiles s on s.id = m.subject_id
   where m.conversation_id = p_conv and m.kind = 'system';
$$;

create or replace function tests.roles(p_conv uuid)
returns text language sql as $$
  select string_agg(p.name || '=' || m.role, ' ' order by m.role, p.name)
    from public.chat_group_members m join public.profiles p on p.id = m.member_id
   where m.conversation_id = p_conv and m.left_at is null;
$$;

create or replace function tests.names(p_conv uuid)
returns text language sql as $$
  select string_agg(e ->> 'name', ',' order by e ->> 'name')
    from jsonb_array_elements(public.group_info(p_conv) -> 'members') e;
$$;

create or replace function tests.reactions(p_conv uuid)
returns text language sql as $$
  select coalesce(string_agg(p.name || ' ' || r.emoji, ', ' order by p.name, r.emoji), '')
    from public.conversation_reactions(p_conv) r join public.profiles p on p.id = r.account_id;
$$;

-- An object as the Storage API leaves it (the bytes do not matter here).
create or replace function tests.object(p_name text, p_mime text)
returns void language sql as $$
  insert into storage.objects (bucket_id, name, metadata)
  values ('chat-media', p_name, jsonb_build_object('mimetype', p_mime, 'size', 1234));
$$;

create or replace function tests.visible(p_name text)
returns integer language sql security invoker as $$
  select count(*)::int from storage.objects where bucket_id = 'chat-media' and name = p_name;
$$;

-- N members F1..Fn, each connected with the owner (the cap's fillers).
create or replace function tests.fillers(p_owner uuid, p_n integer)
returns void language plpgsql as $$
declare v_id uuid;
begin
  for i in 1..p_n loop
    v_id := tests.member('F' || i);
    perform tests.connect(p_owner, v_id);
  end loop;
end;
$$;

-- Does the caller hold the transaction-level advisory lock of this key (what a function took)?
create or replace function tests.holds_lock(p_key text)
returns boolean language sql as $$
  select exists (select 1 from pg_locks
                  where locktype = 'advisory' and pid = pg_backend_pid() and objsubid = 1
                    and ((classid::bigint << 32) | objid::bigint) = hashtextextended(p_key, 0));
$$;

grant usage on schema tests to authenticated;
grant execute on all functions in schema tests to authenticated;

select tests.member('Ida')   as ida \gset
select tests.member('Berit') as berit \gset
select tests.member('Clara') as clara \gset
select tests.member('Dora')  as dora \gset
select tests.member('Emma')  as emma \gset
select tests.member('Fay')   as fay \gset
select tests.member('Greta') as greta \gset
select tests.member('Hanna', false) as hanna \gset

-- Ida knows everybody but Fay; Berit and Clara know each other; Greta is an admin who has hidden herself;
-- Hanna's profile is not finished.
select tests.connect(:'ida', :'berit') as c_ib \gset
select tests.connect(:'ida', :'clara') \gset
select tests.connect(:'ida', :'dora') \gset
select tests.connect(:'ida', :'emma') \gset
select tests.connect(:'ida', :'greta') \gset
select tests.connect(:'ida', :'hanna') \gset
select tests.connect(:'berit', :'clara') \gset
update public.accounts set role = 'admin', hidden = true where id = :'greta';

-- ------------------------------------------------------------------- shapes

select throws_ok(
  format($$ insert into public.conversations (kind, member_a) values ('group', %L) $$, :'ida'),
  '23514', null, 'a group names no two members (conversations_group_shape)');
select throws_ok($$ insert into public.conversations (kind) values ('club') $$, '23514', null,
  'a conversation is a connection, the host''s or a group');
select throws_ok(
  format($$ insert into public.messages (conversation_id, sender_id, kind, body, client_id, actor_id)
            values (%L, %L, 'text', 'hi', gen_random_uuid(), %L) $$, :'c_ib', :'ida', :'ida'),
  '23514', null, 'only a system line names an actor');
select throws_ok(
  format($$ insert into public.messages (conversation_id, kind, body) values (%L, 'system', 'group_nonsense') $$, :'c_ib'),
  '23514', null, 'a system line is one of the known keys');

select tests.act_as(:'ida');
select throws_ok($$ select count(*) from public.chat_groups $$, '42501', null, 'chat_groups has no grant');
select throws_ok($$ select count(*) from public.chat_group_members $$, '42501', null, 'chat_group_members has none either');
reset role;

-- ------------------------------------------------------------- create_group

select tests.act_as(:'ida');
select gen_random_uuid() as k1 \gset
select public.create_group('  Krimi-Runde  ', array[:'berit', :'clara', :'dora']::uuid[], :'k1') as g \gset
reset role;

select is((select kind from public.conversations where id = :'g'), 'group', 'it is a conversation of kind group');
select is((select row(title, history, created_by, source_post_id, entry_closed)::text from public.chat_groups where conversation_id = :'g'),
  row('Krimi-Runde', 'since_join', :'ida'::uuid, null::uuid, false)::text,
  'with the trimmed name, history since_join, her as the maker, no call');
select is(tests.roles(:'g'), 'Ida=admin Berit=member Clara=member Dora=member',
  'she is its admin, the others are in at once as members');
select is((select count(*)::int from public.chat_group_members where conversation_id = :'g' and added_by = :'ida'), 3,
  'the three others were added by her');
select is(tests.lines(:'g'), 'group_created:Ida', 'the first line says who made it');
select is((select count(*)::int from public.messages where conversation_id = :'g'), 1, 'and it is the only message');
select is((select last_read_at is not null and last_read_at = joined_at from public.chat_group_members
            where conversation_id = :'g' and member_id = :'berit'), true, 'a new member''s cursor starts at her joining');
select is((select public.conversation_departed(c) from public.conversations c where c.id = :'g'), false,
  'a group is not „departed“ (its null members are no departure)');
select is((select public.conversation_departed(c) from public.conversations c where c.id = :'c_ib'), false,
  'and a 1:1 conversation of two connected members is not either');

select tests.act_as(:'ida');
select is(public.create_group('Krimi-Runde', array[:'berit', :'clara', :'dora']::uuid[], :'k1'), :'g'::uuid,
  'the same client id again (a lost answer) returns the same group');
reset role;
select is((select count(*)::int from public.chat_groups where created_by = :'ida'), 1, 'one group');

select tests.act_as(:'ida');
select lives_ok(format($$ select public.create_group('Offen', array[%L, %L]::uuid[], gen_random_uuid()) $$, :'berit', :'fay'),
  'a visible stranger can be added to a new group');
select throws_ok(format($$ select public.create_group('Unfertig', array[%L, %L]::uuid[], gen_random_uuid()) $$, :'berit', :'hanna'),
  'group_not_connected', 'a connection whose profile is not finished is not one she may see');
select throws_ok(format($$ select public.create_group('Versteckt', array[%L, %L]::uuid[], gen_random_uuid()) $$, :'berit', :'greta'),
  'group_not_connected', 'a hidden admin cannot be added, and nobody learns that she is hidden');
select throws_ok(format($$ select public.create_group('Allein', array[%L]::uuid[], gen_random_uuid()) $$, :'berit'),
  'group_members_too_few', 'at least two others (D13)');
select throws_ok(format($$ select public.create_group('Allein', array[%L, %L, %L]::uuid[], gen_random_uuid()) $$, :'berit', :'berit', :'ida'),
  'group_members_too_few', 'herself and a double count for nothing');
select throws_ok($$ select public.create_group('Leer', null, gen_random_uuid()) $$,
  'group_members_too_few', 'no list is no group');
select throws_ok(format($$ select public.create_group('   ', array[%L, %L]::uuid[], gen_random_uuid()) $$, :'berit', :'clara'),
  'group_title_invalid', 'a name');
select throws_ok(format($$ select public.create_group(%L, array[%L, %L]::uuid[], gen_random_uuid()) $$, repeat('x', 61), :'berit', :'clara'),
  'group_title_invalid', 'of at most 60 characters');
select lives_ok(format($$ select public.create_group(%L, array[%L, %L]::uuid[], gen_random_uuid()) $$, repeat('x', 60), :'berit', :'clara'),
  '60 are fine');
select throws_ok(format($$ select public.create_group('Ohne Id', array[%L, %L]::uuid[], null) $$, :'berit', :'clara'),
  'group_client_id_required', 'a client id');
select throws_ok(
  format($$ select public.create_group('Zu viele', (select array_agg(gen_random_uuid()) from generate_series(1, 30)), gen_random_uuid()) $$),
  'group_too_many', '30 others are too many (29 and her are 30 members)');
reset role;
select is(tests.roles((select conversation_id from public.chat_groups where created_by = :'ida' and title = 'Offen')),
  'Ida=admin Berit=member Fay=member', 'and the visible stranger is in it at once');

select tests.act_as(null);
select throws_ok(format($$ select public.create_group('Anonym', array[%L, %L]::uuid[], gen_random_uuid()) $$, :'berit', :'clara'),
  'not_signed_in', 'nobody signed in makes none');
reset role;

-- A hidden Orga admin may still create a group with members she may see (she stays hidden to everybody else: she
-- cannot be added, above); an unfinished profile and a banned member still start nothing.
select tests.connect(:'greta', :'berit') \gset
select tests.connect(:'greta', :'clara') \gset
select tests.act_as(:'greta');
select public.create_group('Verborgen', array[:'berit', :'clara']::uuid[], gen_random_uuid()) as greta_g \gset
reset role;
select is(tests.roles(:'greta_g'), 'Greta=admin Berit=member Clara=member',
  'a hidden Orga admin creates a group with visible members');
select tests.connect(:'hanna', :'berit') \gset
select tests.connect(:'hanna', :'clara') \gset
select tests.act_as(:'hanna');
select throws_ok(format($$ select public.create_group('Unfertig', array[%L, %L]::uuid[], gen_random_uuid()) $$, :'berit', :'clara'),
  'group_not_allowed', 'nor does a member whose profile is not finished');
reset role;
update public.accounts set banned_at = now() where id = :'emma';
select tests.act_as(:'emma');
select throws_ok(format($$ select public.create_group('Gesperrt', array[%L, %L]::uuid[], gen_random_uuid()) $$, :'berit', :'clara'),
  'group_not_allowed', 'nor a banned one');
reset role;
update public.accounts set banned_at = null where id = :'emma';

-- Ten a day, and a retry still passes at the limit.
select tests.member('Rita') as rita \gset
select tests.connect(:'rita', :'berit') \gset
select tests.connect(:'rita', :'clara') \gset
select tests.act_as(:'rita');
select gen_random_uuid() as rk \gset
select public.create_group('Rita 1', array[:'berit', :'clara']::uuid[], :'rk') as rg \gset
select count(public.create_group('Rita ' || n, array[:'berit', :'clara']::uuid[], gen_random_uuid())) as rn from generate_series(2, 10) n \gset
select is(:'rn'::int, 9, 'ten groups in a day are fine');
select throws_ok(format($$ select public.create_group('Rita 11', array[%L, %L]::uuid[], gen_random_uuid()) $$, :'berit', :'clara'),
  'group_rate_limited', 'the eleventh is not');
select is(public.create_group('Rita 1', array[:'berit', :'clara']::uuid[], :'rk'), :'rg'::uuid, 'a retry of the first still returns it');
reset role;
select is((select count(*)::int from public.chat_group_rate_log where actor_id = :'rita' and kind = 'group'), 10, 'every group made is in the daily log');
select is((select sum(n)::int from public.chat_group_rate_log where actor_id = :'rita' and kind = 'add'), 20,
  'and the members it started with count as added');
-- Deleting the groups does not give the day back.
delete from public.conversations where id in (select conversation_id from public.chat_groups where created_by = :'rita');
select is((select count(*)::int from public.chat_groups where created_by = :'rita'), 0, 'the groups are gone');
select tests.act_as(:'rita');
select throws_ok(format($$ select public.create_group('Rita neu', array[%L, %L]::uuid[], gen_random_uuid()) $$, :'berit', :'clara'),
  'group_rate_limited', 'but the day''s allowance is not back: deleting groups resets nothing');
reset role;

-- ------------------------------------------------ gates: tables, kinds, direct reads

select tests.act_as(:'ida');
select (public.send_message(:'g', 'Wer fängt an?', gen_random_uuid())).id as i1 \gset
reset role;
select tests.act_as(:'berit');
select (public.send_message(:'g', 'Ich.', gen_random_uuid())).id as b1 \gset
reset role;
select created_at as t_i1 from public.messages where id = :'i1' \gset
select created_at as t_b1 from public.messages where id = :'b1' \gset

select tests.act_as(:'ida');
select is((select count(*)::int from public.messages where conversation_id = :'g'), 0,
  'the table gives a member no group message directly');
select is((select count(*)::int from public.conversations where id = :'g'), 0, 'nor the conversation');
select is(tests.thread(:'g'), '[group_created] | Wer fängt an? | Ich.', 'she reads the group through conversation_messages');
select is((select count(*)::int from public.conversation_messages(:'g', null, 1)), 1, 'a page is cut by its limit');
select is((select body from public.conversation_messages(:'g', null, 1)), 'Ich.', 'newest first');
select is((select count(*)::int from public.conversation_messages(:'g', (:'t_b1')::timestamptz, 50)), 2,
  'before a time: the two older ones');
select is((select count(*)::int from public.conversation_messages(:'g', null, 50, (:'t_i1')::timestamptz)), 1,
  'after a time: the catch-up');
select is((select count(*)::int from public.conversation_messages(:'g', null, 100000)), 3, 'the limit is clamped, not refused');
select is((select count(*)::int from public.conversation_messages(:'c_ib', null, 50)), 1, '1:1 reads as before');
select is((select count(*)::int from jsonb_array_elements(public.inbox() -> 'conversations') e where e ->> 'conversation_id' = :'g'), 1,
  'her inbox lists the group once (chat_groups_inbox_test.sql has the rows)');
select lives_ok($$ select public.inbox_summary() $$, 'nor does the summary');
reset role;

select tests.act_as(:'fay');
select throws_ok(format($$ select * from public.conversation_messages(%L) $$, :'g'),
  'message_conversation_unavailable', 'a stranger reads nothing of it');
select throws_ok(format($$ select public.send_message(%L, 'Hallo?', gen_random_uuid()) $$, :'g'),
  'message_conversation_unavailable', 'nor writes into it');
select throws_ok(format($$ select public.group_info(%L) $$, :'g'), 'group_unavailable', 'nor asks about it');
reset role;

-- Live for the members since G2 (realtime_test.sql has the matrix); no push before G5: messages_push skips a group.
select is((select count(*)::int from realtime.messages where event = 'message.new' and payload ->> 'conversation_id' = :'g'), 3 * 4,
  'a group''s three messages (the line, two texts) are sent to each of its four members');
select is((select count(*)::int from public.push_events where conversation_id = :'g'), 0, 'but no push event');

-- ------------------------------------------------------------------ writing

select tests.act_as(:'ida');
select is((public.send_message(:'g', 'Zweiter Versuch', :'k1')).conversation_id, :'g'::uuid,
  'a client id is hers across all her conversations');
select throws_ok(format($$ select public.send_message(%L, 'Anderswo', %L) $$, :'c_ib', :'k1'),
  'message_client_id_reused', 'and cannot be used twice for different conversations');
select gen_random_uuid() as k2 \gset
select (public.send_message(:'g', 'Noch eins', :'k2')).id as i2 \gset
select is((public.send_message(:'g', 'Noch eins', :'k2')).id, :'i2'::uuid, 'a retry returns the same message');
select is((select count(*)::int from public.conversation_messages(:'g', null, 200)), 5, 'one row for it');
select throws_ok(format($$ select public.send_message(%L, 'Antwort', gen_random_uuid(), %L) $$, :'g', :'c_ib'::uuid),
  'message_reply_unavailable', 'a reply points at a message of this conversation');
select is((public.send_message(:'g', 'Antwort auf Berit', gen_random_uuid(), :'b1')).reply_to, :'b1'::uuid,
  'and a reply to another member''s message is fine');
reset role;

select tests.act_as(:'ida');
select throws_ok(format($$ select public.share_phone(%L, gen_random_uuid()) $$, :'g'),
  'message_phone_group', 'no number goes into a group (D14)');
reset role;
select tests.act_as(:'fay');
select throws_ok(format($$ select public.share_phone(%L, gen_random_uuid()) $$, :'g'),
  'message_conversation_unavailable', 'and the refusal tells a stranger nothing of the group');
reset role;

-- ----------------------------------------------------------------- group_info

select tests.act_as(:'berit');
select is((public.group_info(:'g') ->> 'title'), 'Krimi-Runde', 'group_info: the name');
select is((public.group_info(:'g') ->> 'role'), 'member', 'her role');
select is((public.group_info(:'g') ->> 'can_manage'), 'false', 'a member does not manage');
select is((public.group_info(:'g') ->> 'member_count'), '4', 'the members she sees, herself included');
select is(tests.names(:'g'), 'Berit,Clara,Dora,Ida', 'by name');
select is((public.group_info(:'g') ->> 'history'), 'since_join', 'how much history a later joiner reads');
select is((select e ->> 'role' from jsonb_array_elements(public.group_info(:'g') -> 'members') e where e ->> 'name' = 'Ida'), 'admin',
  'each member with her role');
select is((public.group_info(:'g') ->> 'muted_until'), null, 'not muted');
select is((public.group_info(:'g') ->> 'source_post_id'), null, 'no call behind it');
reset role;
select tests.act_as(:'ida');
select is((public.group_info(:'g') ->> 'can_manage'), 'true', 'an admin manages');
reset role;

-- ----------------------------------------------------------------- the roles

select tests.group_of(:'ida', 'Rollen', array[:'berit', :'clara']::uuid[]) as gr \gset
select tests.act_as(:'berit');
select throws_ok(format($$ select public.set_group_admin(%L, %L, true) $$, :'gr', :'clara'),
  'group_not_admin', 'a member cannot make an admin');
select throws_ok(format($$ select public.set_group_admin(%L, %L, false) $$, :'gr', :'ida'),
  'group_not_admin', 'nor take one back');
reset role;
select tests.act_as(:'ida');
select lives_ok(format($$ select public.set_group_admin(%L, %L, true) $$, :'gr', :'berit'), 'an admin makes any member admin');
select lives_ok(format($$ select public.set_group_admin(%L, %L, true) $$, :'gr', :'berit'), 'again: nothing happens');
reset role;
select is(tests.roles(:'gr'), 'Berit=admin Ida=admin Clara=member', 'two admins');
select is(tests.lines(:'gr'), 'group_created:Ida group_admin:Ida>Berit', 'one line, naming who made whom admin');
select tests.act_as(:'berit');
select lives_ok(format($$ select public.set_group_admin(%L, %L, true) $$, :'gr', :'clara'), 'a second admin makes a third');
select lives_ok(format($$ select public.set_group_admin(%L, %L, false) $$, :'gr', :'ida'), 'and takes the first one back, from another admin');
reset role;
select is(tests.roles(:'gr'), 'Berit=admin Clara=admin Ida=member', 'Ida is a member now');
select tests.act_as(:'ida');
select throws_ok(format($$ select public.set_group_admin(%L, %L, true) $$, :'gr', :'ida'),
  'group_not_admin', 'and cannot undo it');
reset role;
select tests.act_as(:'clara');
select lives_ok(format($$ select public.set_group_admin(%L, %L, false) $$, :'gr', :'berit'), 'one of two admins takes the other back');
select throws_ok(format($$ select public.set_group_admin(%L, %L, false) $$, :'gr', :'clara'),
  'group_last_admin', 'the last admin cannot step down');
select lives_ok(format($$ select public.set_group_admin(%L, %L, true) $$, :'gr', :'ida'), 'she makes another admin first');
select lives_ok(format($$ select public.set_group_admin(%L, %L, false) $$, :'gr', :'clara'), 'then steps down herself');
reset role;
select tests.act_as(:'ida');
select throws_ok(format($$ select public.set_group_admin(%L, %L, false) $$, :'gr', :'ida'),
  'group_last_admin', 'the only admin cannot take it back from herself');
select throws_ok(format($$ select public.set_group_admin(%L, %L, true) $$, :'gr', :'fay'),
  'group_member_unavailable', 'only a member can be made admin');
reset role;
select is(tests.roles(:'gr'), 'Ida=admin Berit=member Clara=member', 'a group always has one admin');
select is(tests.lines(:'gr'),
  'group_created:Ida group_admin:Ida>Berit group_admin:Berit>Clara group_admin_removed:Berit>Ida group_admin_removed:Clara>Berit group_admin:Clara>Ida group_admin_removed:Clara>Clara',
  'every change said who did what to whom');
select tests.act_as(:'fay');
select throws_ok(format($$ select public.set_group_admin(%L, %L, true) $$, :'gr', :'fay'),
  'group_unavailable', 'a stranger asks about no group');
reset role;
-- A banned admin does not count: the only admin who can act cannot step down.
update public.accounts set banned_at = now() where id = :'berit';
select tests.act_as(:'ida');
select lives_ok(format($$ select public.set_group_admin(%L, %L, true) $$, :'gr', :'berit'), 'a banned member may still be made admin');
select throws_ok(format($$ select public.set_group_admin(%L, %L, false) $$, :'gr', :'ida'),
  'group_last_admin', 'but she is no stand-in: the only active admin cannot step down');
reset role;
update public.accounts set banned_at = null where id = :'berit';

-- ---------------------------------------------------- last-admin handover, delete

select tests.group_of(:'ida', 'Staffel', array[:'berit', :'clara', :'dora']::uuid[]) as gh \gset
-- The longest member: Clara joined three days ago, the others later.
update public.chat_group_members set joined_at = now() - interval '3 days' where conversation_id = :'gh' and member_id = :'clara';
select tests.act_as(:'berit');
select lives_ok(format($$ select public.leave_group(%L) $$, :'gh'), 'a member leaves');
reset role;
select is(tests.roles(:'gh'), 'Ida=admin Clara=member Dora=member', 'the admin is the same, and she is not in the list');
select is((select left_reason from public.chat_group_members where conversation_id = :'gh' and member_id = :'berit'), 'left', 'her row says she left');
select is((select left_at is not null from public.chat_group_members where conversation_id = :'gh' and member_id = :'berit'), true, 'and when');
select tests.act_as(:'ida');
select is(tests.thread(:'gh'), '[group_created] | [group_left]', 'the others read the quiet line (D8)');
select lives_ok(format($$ select public.leave_group(%L) $$, :'gh'), 'the only admin leaves');
reset role;
select is(tests.roles(:'gh'), 'Clara=admin Dora=member', 'the longest member is admin now');
select is(tests.lines(:'gh'), 'group_created:Ida group_left:Berit group_left:Ida group_admin>Clara',
  'with a line that names her (and no one who made her)');
select tests.act_as(:'ida');
select throws_ok(format($$ select public.leave_group(%L) $$, :'gh'), 'group_unavailable', 'nobody leaves twice');
reset role;
select tests.act_as(:'clara');
select lives_ok(format($$ select public.leave_group(%L) $$, :'gh'), 'the new admin leaves too');
reset role;
select is(tests.roles(:'gh'), 'Dora=admin', 'and the last member is admin');
select tests.act_as(:'dora');
select lives_ok(format($$ select public.leave_group(%L) $$, :'gh'), 'the last member leaves');
reset role;
select is((select count(*)::int from public.conversations where id = :'gh'), 0, 'nobody left: the group is deleted');
select is((select count(*)::int from public.chat_groups where conversation_id = :'gh'), 0, 'with its group row');
select is((select count(*)::int from public.messages where conversation_id = :'gh'), 0, 'its messages');
select is((select count(*)::int from public.chat_group_members where conversation_id = :'gh'), 0, 'and its members');

-- A second admin keeps the first one's place: nobody is promoted.
select tests.group_of(:'ida', 'Zwei Admins', array[:'berit', :'clara']::uuid[]) as g2 \gset
select tests.act_as(:'ida');
select public.set_group_admin(:'g2', :'berit', true);
select public.leave_group(:'g2');
reset role;
select is(tests.roles(:'g2'), 'Berit=admin Clara=member', 'an admin leaving while another stays promotes nobody');
select is(tests.lines(:'g2'), 'group_created:Ida group_admin:Ida>Berit group_left:Ida', 'and says nothing more');

-- ------------------------------------------------------------ add and remove

select tests.group_of(:'ida', 'Verwalten', array[:'berit', :'clara']::uuid[]) as ga \gset
select tests.act_as(:'berit');
select throws_ok(format($$ select public.add_group_members(%L, array[%L]::uuid[]) $$, :'ga', :'dora'),
  'group_not_admin', 'a member adds nobody');
select throws_ok(format($$ select public.remove_group_member(%L, %L) $$, :'ga', :'clara'),
  'group_not_admin', 'nor removes');
select throws_ok(format($$ select public.rename_group(%L, 'Meins') $$, :'ga'),
  'group_not_admin', 'nor renames');
reset role;

select tests.act_as(:'ida');
select is(public.add_group_members(:'ga', array[:'dora']::uuid[]), 1, 'an admin adds one of her connections');
select is(public.add_group_members(:'ga', array[:'dora', :'berit']::uuid[]), 0, 'one who is in already is skipped');
select is(public.add_group_members(:'ga', array[:'fay']::uuid[]), 1, 'an admin adds a visible stranger');
select throws_ok(format($$ select public.add_group_members(%L, array[%L]::uuid[]) $$, :'ga', :'greta'),
  'group_not_connected', 'not a hidden admin');
select throws_ok(format($$ select public.add_group_members(%L, array[%L]::uuid[]) $$, :'ga', :'hanna'),
  'group_not_connected', 'not an unfinished profile');
select throws_ok(format($$ select public.add_group_members(%L, '{}') $$, :'ga'),
  'group_members_too_few', 'at least one');
select throws_ok(format($$ select public.add_group_members(%L, array[%L]::uuid[]) $$, gen_random_uuid(), :'emma'),
  'group_unavailable', 'a group that is not there');
reset role;
select is(tests.roles(:'ga'), 'Ida=admin Berit=member Clara=member Dora=member Fay=member', 'Dora and Fay are members');
select is(tests.lines(:'ga'), 'group_created:Ida group_added:Ida>Dora group_added:Ida>Fay', 'one line for each, none for the skipped');
select is((select added_by from public.chat_group_members where conversation_id = :'ga' and member_id = :'dora'), :'ida'::uuid, 'added by Ida');

-- Berit becomes admin and can add only her own connections: Emma knows only Ida.
select tests.act_as(:'ida');
select public.set_group_admin(:'ga', :'berit', true);
reset role;
select tests.act_as(:'berit');
select is(public.add_group_members(:'ga', array[:'emma']::uuid[]), 1, 'an admin adds a visible stranger of her own');
reset role;

select tests.act_as(:'ida');
select throws_ok(format($$ select public.remove_group_member(%L, %L) $$, :'ga', :'ida'),
  'group_remove_self', 'an admin does not remove herself');
select lives_ok(format($$ select public.remove_group_member(%L, %L) $$, :'ga', :'emma'), 'an admin removes her again');
reset role;
select is((select left_reason from public.chat_group_members where conversation_id = :'ga' and member_id = :'emma'), 'removed', 'Emma was in and is removed now');
select tests.act_as(:'dora');
select (public.send_message(:'ga', 'Hallo zusammen', gen_random_uuid())).id as d1 \gset
reset role;
select tests.act_as(:'ida');
select lives_ok(format($$ select public.remove_group_member(%L, %L) $$, :'ga', :'dora'), 'an admin removes a member');
reset role;
select is((select left_reason from public.chat_group_members where conversation_id = :'ga' and member_id = :'dora'), 'removed', 'removed, not left');
select is(tests.lines(:'ga'), 'group_created:Ida group_added:Ida>Dora group_added:Ida>Fay group_admin:Ida>Berit group_added:Berit>Emma group_removed:Ida>Emma group_removed:Ida>Dora', 'and the line says who added and removed whom');

select tests.act_as(:'dora');
select throws_ok(format($$ select * from public.conversation_messages(%L) $$, :'ga'),
  'message_conversation_unavailable', 'she reads nothing of it any more');
select throws_ok(format($$ select public.send_message(%L, 'Noch da?', gen_random_uuid()) $$, :'ga'),
  'message_conversation_unavailable', 'writes nothing');
select throws_ok(format($$ select public.group_info(%L) $$, :'ga'), 'group_unavailable', 'and sees no group info');
select throws_ok(format($$ select public.mark_read(%L) $$, :'ga'), 'message_conversation_unavailable', 'marks nothing read');
select throws_ok(format($$ select public.leave_group(%L) $$, :'ga'), 'group_unavailable', 'and leaves nothing');
reset role;

select tests.act_as(:'berit');
select is(tests.thread(:'ga'), '[group_created] | [group_added] | [group_added] | [group_admin] | [group_added] | [group_removed] | Hallo zusammen | [group_removed]',
  'her messages stay for the others, under her name');
reset role;
select is((select sender_id from public.messages where id = :'d1'), :'dora'::uuid, 'under her name');

-- Added back by an admin: a new joined_at, and she reads from there (since_join).
select tests.act_as(:'ida');
select public.send_message(:'ga', 'Während du weg warst', gen_random_uuid());
select is(public.add_group_members(:'ga', array[:'dora']::uuid[]), 1, 'an admin adds a removed member back');
reset role;
select is((select left_at is null and left_reason is null and role = 'member' from public.chat_group_members
            where conversation_id = :'ga' and member_id = :'dora'), true, 'a plain member again');
select tests.act_as(:'dora');
select is(tests.thread(:'ga'), '[group_added]', 'she reads from her return on, not what was said while she was away');
reset role;

-- Rename.
select tests.act_as(:'ida');
select is(public.rename_group(:'ga', '  Neue Runde '), 'Neue Runde', 'an admin renames: the trimmed name');
select is(public.rename_group(:'ga', 'Neue Runde'), 'Neue Runde', 'the same name again');
select throws_ok(format($$ select public.rename_group(%L, '') $$, :'ga'), 'group_title_invalid', 'a name');
select throws_ok(format($$ select public.rename_group(%L, %L) $$, :'ga', repeat('y', 61)), 'group_title_invalid', 'of at most 60 characters');
reset role;
select is((select title from public.chat_groups where conversation_id = :'ga'), 'Neue Runde', 'it is renamed');
select is((select count(*)::int from public.messages where conversation_id = :'ga' and body = 'group_renamed'), 1, 'one line, none for the same name');

-- A member leaves; her messages stay.
select tests.act_as(:'clara');
select lives_ok(format($$ select public.leave_group(%L) $$, :'ga'), 'a member leaves');
select throws_ok(format($$ select * from public.conversation_messages(%L) $$, :'ga'),
  'message_conversation_unavailable', 'and reads nothing');
reset role;

-- ---------------------------------------------------------- the cap, at 30

select tests.fillers(:'ida', 29);
select array_to_string(array(select id from public.profiles where name ~ '^F[0-9]+$' order by name), ',') as f29 \gset
select array_to_string(array(select id from public.profiles where name ~ '^F[0-9]+$' order by name limit 28), ',') as f28 \gset

update public.chat_group_rate_log set created_at = now() - interval '2 days' where actor_id = :'ida';
select tests.act_as(:'ida');
select public.create_group('Neunundzwanzig', string_to_array(:'f28', ',')::uuid[], gen_random_uuid()) as g29 \gset
select public.create_group('Voll', string_to_array(:'f29', ',')::uuid[], gen_random_uuid()) as g30 \gset
reset role;
update public.chat_group_rate_log set created_at = now() - interval '2 days' where actor_id = :'ida';
select is((select count(*)::int from public.chat_group_members where conversation_id = :'g29' and left_at is null), 29,
  'a group of her and 28 others');
select is((select count(*)::int from public.chat_group_members where conversation_id = :'g30' and left_at is null), 30,
  'and of her and 29 others: 30, the most');

select tests.act_as(:'ida');
select throws_ok(format($$ select public.add_group_members(%L, array[%L]::uuid[]) $$, :'g30', :'berit'),
  'group_full', 'the 31st is refused');
select throws_ok(format($$ select public.add_group_members(%L, array[%L, %L]::uuid[]) $$, :'g29', :'berit', :'clara'),
  'group_full', 'two at 29 do not both fit: the call is refused as a whole');
reset role;
select is((select count(*)::int from public.chat_group_members where conversation_id = :'g29' and left_at is null), 29, 'and nobody came in');
select tests.act_as(:'ida');
select is(public.add_group_members(:'g29', array[:'berit']::uuid[]), 1, 'one at 29 does');
select throws_ok(format($$ select public.add_group_members(%L, array[%L]::uuid[]) $$, :'g29', :'clara'),
  'group_full', 'the next is refused');
select lives_ok(format($$ select public.remove_group_member(%L, %L) $$, :'g29', :'berit'), 'one leaves');
select is(public.add_group_members(:'g29', array[:'clara']::uuid[]), 1, 'and there is room for one');
reset role;
select is((select count(*)::int from public.chat_group_members where conversation_id = :'g29' and left_at is null), 30,
  'never more than 30 active members');
-- The cap is checked under the group's lock (a second adder waits for the first): the lock is taken.
select is(tests.holds_lock('chat_group:' || :'g29'), true, 'adding took the group''s advisory lock, so two adds at once cannot both pass the cap');
select is(tests.holds_lock('chat_group:' || :'g'), false, 'and only that group''s');

-- 60 added members a day, per admin.
select tests.member('Vera') as vera \gset
select tests.connect(:'vera', :'berit') \gset
select tests.connect(:'vera', :'clara') \gset
select tests.connect(:'vera', :'dora') \gset
select tests.connect(:'vera', :'emma') \gset
select tests.group_of(:'vera', 'Viele', array[:'berit', :'clara']::uuid[]) as gm \gset
insert into public.chat_group_rate_log (actor_id, kind, n) values (:'vera', 'add', 59);
select tests.act_as(:'vera');
select throws_ok(format($$ select public.add_group_members(%L, array[%L, %L]::uuid[]) $$, :'gm', :'dora', :'emma'),
  'group_rate_limited', '60 additions in a day are the most: 59 and two are too many');
select is(public.add_group_members(:'gm', array[:'dora']::uuid[]), 1, 'but one more is fine');
select is(tests.holds_lock('chat_group_rate:' || :'vera'), true, 'a member''s makings and addings are checked under a lock of hers, so two groups at once cannot both pass');
reset role;
-- The additions are counted, not the lines or the group: the group goes, the 60 stay, and a new group starts with members.
delete from public.conversations where id = :'gm';
select tests.act_as(:'vera');
select throws_ok(format($$ select public.create_group('Neu', array[%L, %L]::uuid[], gen_random_uuid()) $$, :'berit', :'clara'),
  'group_rate_limited', 'a group Vera starts counts its members too: 60 used, two more refused, though her group is gone');
reset role;

-- ----------------------------------------------------------- history, both ways

select tests.group_of(:'ida', 'Fenster', array[:'berit', :'clara']::uuid[]) as gw \gset
select tests.act_as(:'ida');
select public.send_message(:'gw', 'w1', gen_random_uuid());
reset role;
select tests.act_as(:'berit');
select public.send_message(:'gw', 'w2', gen_random_uuid());
reset role;
select tests.act_as(:'ida');
select public.add_group_members(:'gw', array[:'dora']::uuid[]);
select public.send_message(:'gw', 'w3', gen_random_uuid());
select is(tests.thread(:'gw'), '[group_created] | w1 | w2 | [group_added] | w3', 'a member who was there reads everything');
reset role;
select tests.act_as(:'dora');
select is(tests.thread(:'gw'), '[group_added] | w3', 'a group made by hand starts at her joining (since_join)');
reset role;
update public.chat_groups set history = 'all' where conversation_id = :'gw';
select tests.act_as(:'dora');
select is(tests.thread(:'gw'), '[group_created] | w1 | w2 | [group_added] | w3', 'a group with history all shows her the whole history');
reset role;
update public.chat_groups set history = 'since_join' where conversation_id = :'gw';

select tests.act_as(:'berit');
select public.leave_group(:'gw');
select throws_ok(format($$ select * from public.conversation_messages(%L) $$, :'gw'),
  'message_conversation_unavailable', 'a member who left reads nothing');
select is((select count(*)::int from public.messages where conversation_id = :'gw'), 0, 'not through the table either');
reset role;
select tests.act_as(:'ida');
select is(tests.thread(:'gw'), '[group_created] | w1 | w2 | [group_added] | w3 | [group_left]', 'and her words stay for the others');
reset role;

-- ----------------------------------------------------------------- the blocks

-- Ida, Berit, Clara, Dora. Ida blocks Berit (nobody is removed and nothing is said).
select tests.group_of(:'ida', 'Block', array[:'berit', :'clara', :'dora']::uuid[]) as gb \gset
select tests.act_as(:'ida');
select public.set_group_admin(:'gb', :'berit', true);
reset role;
select tests.act_as(:'berit');
select public.send_message(:'gb', 'b-vor', gen_random_uuid());
select (public.send_message(:'gb', 'Berit schreibt', gen_random_uuid())).id as bm1 \gset
reset role;
select tests.act_as(:'clara');
select (public.send_message(:'gb', 'Clara schreibt', gen_random_uuid())).id as cm1 \gset
select (public.send_message(:'gb', 'Clara antwortet Berit', gen_random_uuid(), :'bm1')).id as cm2 \gset
reset role;
select tests.act_as(:'ida');
select (public.send_message(:'gb', 'Ida schreibt', gen_random_uuid())).id as im1 \gset
reset role;
-- Reactions before the block.
select tests.act_as(:'berit');
insert into public.message_reactions (message_id, account_id, emoji) values (:'cm1', :'berit', '📚');
reset role;
select tests.act_as(:'clara');
insert into public.message_reactions (message_id, account_id, emoji) values (:'bm1', :'clara', '❤️');
reset role;
select tests.act_as(:'ida');
insert into public.message_reactions (message_id, account_id, emoji) values (:'cm1', :'ida', '🔥');
select is(tests.reactions(:'gb'), 'Berit 📚, Clara ❤️, Ida 🔥', 'before a block she sees every reaction');
reset role;
-- Berit blocked Emma long before: an admin may still add her.
select tests.act_as(:'berit');
select public.block_member(:'emma');
reset role;

select tests.act_as(:'ida');
select public.block_member(:'berit');
reset role;
select is((select count(*)::int from public.chat_group_members where conversation_id = :'gb' and left_at is null), 4, 'nobody is removed by a block');

select tests.act_as(:'ida');
select is(tests.thread(:'gb'), '[group_created] | Clara schreibt | Clara antwortet Berit | Ida schreibt',
  'Ida no longer reads Berit: not her words, not the line that names her');
select is(tests.names(:'gb'), 'Clara,Dora,Ida', 'nor sees her in the member list');
select is(public.group_info(:'gb') ->> 'member_count', '3', 'the count is what she sees');
select is(tests.reactions(:'gb'), 'Ida 🔥', 'nor her reactions, nor those on her messages (Ida''s own stays)');
select is((select count(*)::int from public.conversation_message(:'bm1')), 0, 'the message Berit wrote is no message to her: „Nachricht nicht verfügbar“');
select is((select reply_to from public.conversation_message(:'cm2')), :'bm1'::uuid, 'Clara''s answer shows what it points at');
select throws_ok(format($$ select public.send_message(%L, 'Antwort', gen_random_uuid(), %L) $$, :'gb', :'bm1'),
  'message_reply_unavailable', 'and she cannot answer it');
select throws_ok(format($$ insert into public.message_reactions (message_id, account_id, emoji) values (%L, auth.uid(), '😂') $$, :'bm1'),
  '42501', null, 'nor react to it');
reset role;

select tests.act_as(:'berit');
select is(tests.thread(:'gb'), 'b-vor | Berit schreibt | Clara schreibt | Clara antwortet Berit',
  'Berit does not read Ida: not her words, not the lines she made (the group, her admin)');
select is(tests.names(:'gb'), 'Berit,Clara,Dora', 'nor does she see her');
select is(tests.reactions(:'gb'), 'Berit 📚, Clara ❤️', 'nor Ida''s reactions');
select is((select count(*)::int from public.conversation_message(:'im1')), 0, 'Ida''s message is not hers to read');
select lives_ok(format($$ select public.send_message(%L, 'Ich bin noch da', gen_random_uuid()) $$, :'gb'),
  'she is still in the group and writes');
reset role;

select tests.act_as(:'clara');
select is(tests.thread(:'gb'),
  '[group_created] | [group_admin] | b-vor | Berit schreibt | Clara schreibt | Clara antwortet Berit | Ida schreibt | Ich bin noch da',
  'everybody else sees everything, both of them');
select is(tests.names(:'gb'), 'Berit,Clara,Dora,Ida', 'both in the list');
select is(tests.reactions(:'gb'), 'Berit 📚, Clara ❤️, Ida 🔥', 'and every reaction');
select is((select count(*)::int from public.conversation_message(:'bm1')), 1, 'and the quoted message');
reset role;

-- The set a page shows and the one-message read agree for every member, every message.
select tests.claims(:'ida');
select is((select count(*)::int from public.messages m
            where m.conversation_id = :'gb'
              and exists (select 1 from public.conversation_message(m.id))
                  <> (m.id in (select id from public.conversation_messages(:'gb', null, 200)))), 0,
  'conversation_message and conversation_messages agree about every message (Ida)');
select tests.claims(:'berit');
select is((select count(*)::int from public.messages m
            where m.conversation_id = :'gb'
              and exists (select 1 from public.conversation_message(m.id))
                  <> (m.id in (select id from public.conversation_messages(:'gb', null, 200)))), 0,
  'and for Berit');
select tests.claims(:'dora');
select is((select count(*)::int from public.messages m
            where m.conversation_id = :'gb'
              and exists (select 1 from public.conversation_message(m.id))
                  <> (m.id in (select id from public.conversation_messages(:'gb', null, 200)))), 0,
  'and for Dora');
reset role;

-- A failed lookup never widens to the window: with p_one a null message finds nothing, without it p_message is ignored.
select tests.claims(:'clara');
select is((select count(*)::int from public.group_messages_readable(:'gb', null, null, null, null, true)), 0,
  'p_one with a null message finds no message');
select is((select count(*)::int from public.group_messages_readable(:'gb', null, null, null, null, false)) > 0, true,
  'and without p_one the window is the window');
select is((select count(*)::int from public.group_messages_readable(:'gb', :'cm1', null, null, null, true)), 1,
  'with a message it is that one');
select set_config('request.jwt.claims', '', true);

-- An admin can still add a member whom another member blocked (refusing it would tell the admin about the block).
select tests.act_as(:'ida');
select is(public.add_group_members(:'gb', array[:'emma']::uuid[]), 1, 'an admin adds Emma although Berit blocked her (nobody tells the admin)');
select public.unblock_member(:'berit');
select is(tests.thread(:'gb'), '[group_created] | [group_admin] | b-vor | Berit schreibt | Clara schreibt | Clara antwortet Berit | Ida schreibt | Ich bin noch da | [group_added]',
  'unblocking brings it all back');
reset role;

-- A banned member vanishes for everybody; unban brings her back.
update public.accounts set banned_at = now() where id = :'clara';
select tests.act_as(:'ida');
select is(tests.thread(:'gb'), '[group_created] | [group_admin] | b-vor | Berit schreibt | Ida schreibt | Ich bin noch da | [group_added]',
  'a banned member''s words are gone for everybody');
select is(tests.names(:'gb'), 'Berit,Dora,Emma,Ida', 'and she is not in the list');
select is(tests.reactions(:'gb'), '', 'nor her reactions, nor those on her messages');
reset role;
select is(public.group_member_active(:'gb', :'clara'), false, 'she is not an active member while banned');
select is((select left_at is null from public.chat_group_members where conversation_id = :'gb' and member_id = :'clara'), true, 'her row stays');
select tests.act_as(:'clara');
select throws_ok(format($$ select public.send_message(%L, 'Gesperrt', gen_random_uuid()) $$, :'gb'),
  'message_conversation_unavailable', 'and she writes nothing');
reset role;
update public.accounts set banned_at = null where id = :'clara';
select tests.act_as(:'ida');
select is((select count(*)::int from public.conversation_messages(:'gb', null, 200) where body = 'Clara schreibt'), 1, 'unban brings her back');
reset role;

-- ----------------------------------------------------------------- reactions

select tests.group_of(:'ida', 'Reaktionen', array[:'berit', :'clara']::uuid[]) as gx \gset
select tests.act_as(:'ida');
select (public.send_message(:'gx', 'x1', gen_random_uuid())).id as x1 \gset
reset role;
select id as xsys from public.messages where conversation_id = :'gx' and kind = 'system' \gset
select tests.act_as(:'berit');
select lives_ok(format($$ insert into public.message_reactions (message_id, account_id, emoji) values (%L, auth.uid(), '📚') $$, :'x1'),
  'a member reacts to a message of the group');
select lives_ok(format($$ insert into public.message_reactions (message_id, account_id, emoji) values (%L, auth.uid(), '🔥')
                          on conflict (message_id, account_id) do update set emoji = excluded.emoji $$, :'x1'),
  'an upsert replaces it (what the app sends)');
select is(tests.reactions(:'gx'), 'Berit 🔥', 'she reads it through conversation_reactions');
select is((select count(*)::int from public.message_reactions where message_id = :'x1'), 1, 'through the table only her own');
select throws_ok(format($$ insert into public.message_reactions (message_id, account_id, emoji) values (%L, %L, '😂') $$, :'x1', :'clara'),
  '42501', null, 'never in another member''s name');
select throws_ok(format($$ insert into public.message_reactions (message_id, account_id, emoji) values (%L, auth.uid(), '😂') $$, :'xsys'),
  '42501', null, 'not on a system line');
reset role;
select tests.act_as(:'clara');
select lives_ok(format($$ insert into public.message_reactions (message_id, account_id, emoji) values (%L, auth.uid(), '😮') $$, :'x1'),
  'a second member reacts too');
select is(tests.reactions(:'gx'), 'Berit 🔥, Clara 😮', 'each reads both');
select is((select count(*)::int from public.message_reactions where message_id = :'x1'), 1, 'while the table gives each only her own');
reset role;
select tests.act_as(:'fay');
select throws_ok(format($$ select * from public.conversation_reactions(%L) $$, :'gx'), 'message_conversation_unavailable',
  'a stranger reads none');
select throws_ok(format($$ insert into public.message_reactions (message_id, account_id, emoji) values (%L, auth.uid(), '😂') $$, :'x1'),
  '42501', null, 'and reacts to nothing');
reset role;
select is((select count(*)::int from realtime.messages where event = 'message.reaction' and payload ->> 'conversation_id' = :'gx'), 9,
  'the reactions of a group are live to its members (three changes, each sent to the three members; realtime_test.sql has the matrix)');
-- A later joiner reacts only to what she may read.
select tests.act_as(:'ida');
select public.add_group_members(:'gx', array[:'dora']::uuid[]);
select (public.send_message(:'gx', 'x2', gen_random_uuid())).id as x2 \gset
reset role;
select tests.act_as(:'dora');
select throws_ok(format($$ insert into public.message_reactions (message_id, account_id, emoji) values (%L, auth.uid(), '😂') $$, :'x1'),
  '42501', null, 'not on a message from before her joining');
select lives_ok(format($$ insert into public.message_reactions (message_id, account_id, emoji) values (%L, auth.uid(), '😂') $$, :'x2'),
  'but on one after it');
select is(tests.reactions(:'gx'), 'Dora 😂', 'she reads only the reactions on what she reads');
reset role;
-- Leaving ends it.
select tests.act_as(:'berit');
select public.leave_group(:'gx');
select throws_ok(format($$ select * from public.conversation_reactions(%L) $$, :'gx'), 'message_conversation_unavailable',
  'and reads none');
reset role;
-- 1:1 reads through the same function, as before.
select tests.act_as(:'ida');
select (public.send_message(:'c_ib', 'Eins zu eins', gen_random_uuid())).id as o1 \gset
insert into public.message_reactions (message_id, account_id, emoji) values (:'o1', :'ida', '❤️');
select is(tests.reactions(:'c_ib'), 'Ida ❤️', 'a 1:1 conversation''s reactions through conversation_reactions');
select is((select count(*)::int from public.message_reactions where message_id = :'o1'), 1, 'and still through the table');
select is((select count(*)::int from public.conversation_message(:'o1')), 1, 'conversation_message reads a 1:1 message');
select is((select count(*)::int from public.conversation_message(null)), 0, 'a null id is no message');
reset role;
select tests.act_as(:'fay');
select is((select count(*)::int from public.conversation_message(:'o1')), 0, 'a stranger reads none of it');
select throws_ok(format($$ select * from public.conversation_reactions(%L) $$, :'c_ib'), 'message_conversation_unavailable', 'nor its reactions');
reset role;

-- ------------------------------------------------------------------- the bucket

select tests.group_of(:'ida', 'Bilder', array[:'berit', :'clara']::uuid[]) as gp \gset
select format('%s/%s/%s.jpg', :'gp', :'ida', gen_random_uuid()) as p1 \gset
select format('%s/%s/%s.jpg', :'gp', :'ida', gen_random_uuid()) as p2 \gset
select format('%s/%s/%s.jpg', :'gp', :'berit', gen_random_uuid()) as p3 \gset
select tests.object(:'p1', 'image/jpeg');
select tests.object(:'p2', 'image/jpeg');
select tests.object(:'p3', 'image/jpeg');

select tests.act_as(:'ida');
select is(tests.visible(:'p1'), 1, 'her own upload before it is sent: she reads it');
reset role;
select tests.act_as(:'berit');
select is(tests.visible(:'p1'), 0, 'the others do not');
select is(tests.visible(:'p3'), 1, 'she reads her own');
reset role;

select tests.act_as(:'ida');
select lives_ok(
  format($$ insert into storage.objects (bucket_id, name, owner_id, metadata)
            values ('chat-media', %L, auth.uid()::text, '{"mimetype":"image/jpeg"}') $$,
         format('%s/%s/%s.jpg', :'gp', :'ida', gen_random_uuid())),
  'a member writes a photo into her folder of a group');
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name, metadata) values ('chat-media', %L, '{"mimetype":"image/jpeg"}') $$,
         format('%s/%s/%s.jpg', :'gp', :'berit', gen_random_uuid())),
  '42501', null, 'not into another member''s folder');
select is((public.send_media(:'gp', 'image', :'p1', 800, 600, gen_random_uuid())).media_path, :'p1', 'she sends it');
reset role;
select tests.act_as(:'berit');
select public.send_media(:'gp', 'image', :'p3', 800, 600, gen_random_uuid());
select is(tests.thread(:'gp'), '[group_created] | <image> | <image>', 'a photo is a message of the group');
select is(tests.visible(:'p1'), 1, 'every member reads a sent photo');
reset role;
select tests.act_as(:'fay');
select is(tests.visible(:'p1'), 0, 'a stranger does not');
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name, metadata) values ('chat-media', %L, '{"mimetype":"image/jpeg"}') $$,
         format('%s/%s/%s.jpg', :'gp', :'fay', gen_random_uuid())),
  '42501', null, 'nor writes into the group''s folder');
reset role;

-- A later joiner does not read what was sent before her joining; one across a block does not read it either.
select tests.act_as(:'ida');
select public.add_group_members(:'gp', array[:'dora']::uuid[]);
reset role;
select tests.act_as(:'dora');
select is(tests.visible(:'p1'), 0, 'a photo from before her joining is not hers to read');
reset role;
select tests.act_as(:'ida');
select public.block_member(:'clara');
reset role;
select tests.act_as(:'clara');
select is(tests.visible(:'p1'), 0, 'a member across a block does not read the photo');
select is(tests.visible(:'p3'), 1, 'but one of the others');
reset role;
select tests.act_as(:'ida');
select public.unblock_member(:'clara');
reset role;
select tests.act_as(:'ida');
select public.remove_group_member(:'gp', :'clara');
reset role;
select tests.act_as(:'clara');
select is(tests.visible(:'p3'), 0, 'a removed member reads no photo of the group');
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name, metadata) values ('chat-media', %L, '{"mimetype":"image/jpeg"}') $$,
         format('%s/%s/%s.jpg', :'gp', :'clara', gen_random_uuid())),
  '42501', null, 'and writes none');
reset role;
-- A photo of a banned member goes with her.
update public.accounts set banned_at = now() where id = :'berit';
select tests.act_as(:'ida');
select is(tests.visible(:'p3'), 0, 'a banned member''s photo is gone for the others');
reset role;
update public.accounts set banned_at = null where id = :'berit';

-- ------------------------------------------------------------------- mark_read

select tests.group_of(:'ida', 'Gelesen', array[:'berit', :'clara']::uuid[]) as gk \gset
select tests.act_as(:'berit');
select (public.send_message(:'gk', 'k1', gen_random_uuid())).id as k_1 \gset
select public.send_message(:'gk', 'k2', gen_random_uuid());
reset role;
select tests.act_as(:'clara');
select public.send_message(:'gk', 'k3', gen_random_uuid());
reset role;
select created_at as t_k1 from public.messages where id = :'k_1' \gset
select tests.act_as(:'ida');
select public.send_message(:'gk', 'k4 (hers)', gen_random_uuid());
select is(public.mark_read(:'gk', (:'t_k1')::timestamptz), 1,
  'the cursor moves to a message: one newly read');
select is(public.mark_read(:'gk'), 2, 'then to now: the other two (not hers, no line)');
select is(public.mark_read(:'gk'), 0, 'again: none');
select is(public.mark_read(:'gk', now() - interval '1 year'), 0, 'an old time moves nothing');
reset role;
select is((select last_read_at > joined_at from public.chat_group_members where conversation_id = :'gk' and member_id = :'ida'), true,
  'her cursor is at the newest');
select is((select count(*)::int from public.messages where conversation_id = :'gk' and read_at is not null), 0,
  'a group has no read receipts: read_at is never set');
select tests.act_as(:'berit');
select public.mark_read(:'gk', now() + interval '1 day');
reset role;
select is((select last_read_at <= clock_timestamp() from public.chat_group_members where conversation_id = :'gk' and member_id = :'berit'), true,
  'a cursor never runs ahead of now');
select tests.act_as(:'fay');
select throws_ok(format($$ select public.mark_read(%L) $$, :'gk'), 'message_conversation_unavailable', 'a stranger marks nothing read');
reset role;
select tests.act_as(:'ida');
select is(public.mark_read(:'c_ib'), 0, '1:1 still marks the other''s messages (the suites cover it)');
reset role;

-- The messages that are hers to read decide what a cursor covers: a blocked member's are not counted.
select tests.act_as(:'clara');
select public.block_member(:'berit');
select public.send_message(:'gk', 'k5', gen_random_uuid());
reset role;
select tests.act_as(:'berit');
select public.send_message(:'gk', 'k6 (blocked)', gen_random_uuid());
reset role;
select tests.act_as(:'clara');
select is(public.mark_read(:'gk'), 1, 'only k4 counts: k1, k2 and k6 are the blocked member''s, k3 and k5 her own');
select public.unblock_member(:'berit');
reset role;

-- --------------------------------------------------- a call's post and group_info

select tests.act_as(:'ida');
select public.create_post(gen_random_uuid(), 'book', 'all', null, null, null, '{"status":"buddy","title":"Effi Briest"}') as post \gset
reset role;
select tests.group_of(:'ida', 'Effi Briest', array[:'berit', :'clara']::uuid[]) as gc \gset
update public.chat_groups set source_post_id = :'post', history = 'all',
       book = '{"title":"Effi Briest","author":"Theodor Fontane","isbn":"9783150000000"}' where conversation_id = :'gc';
select tests.act_as(:'berit');
select is(public.group_info(:'gc') ->> 'source_post_id', :'post', 'a member who may read the call''s post gets its id');
select is(public.group_info(:'gc') -> 'book' ->> 'title', 'Effi Briest', 'and the book');
reset role;
update public.feed_posts set hidden_at = now() where id = :'post';
select tests.act_as(:'berit');
select is(public.group_info(:'gc') ->> 'source_post_id', null, 'hidden by the Orga: no link to it');
reset role;
select throws_ok(
  $$ update public.chat_groups set book = '{"title":"X","extra":1}' where source_post_id is not null $$,
  '23514', null, 'a book snapshot has the call''s fields only');
select throws_ok(
  $$ update public.chat_groups set book = '{"title":"X","cover":"nope.jpg"}' where source_post_id is not null $$,
  '23514', null, 'with a cover path the books function makes');
select throws_ok(
  $$ update public.chat_groups set title = '' where source_post_id is not null $$,
  '23514', null, 'a title');

-- ---------------------------------------------------- the 1:1 paths are untouched

select tests.act_as(:'berit');
select lives_ok(format($$ select public.send_message(%L, 'Hallo Ida', gen_random_uuid()) $$, :'c_ib'), '1:1 still sends');
select is((select count(*)::int from public.messages where conversation_id = :'c_ib'), 3, 'and reads through the table (policy)');
select is((select member_id from public.conversation_info(:'c_ib')), :'ida'::uuid, 'conversation_info still names the partner');
select is((select count(*)::int from public.conversation_info(:'g')), 0, 'and says nothing about a group (group_info does)');
select is(public.conversation_with(:'ida'), :'c_ib'::uuid, 'conversation_with still finds the 1:1 conversation');
reset role;
select is((select count(*)::int from public.push_events where conversation_id = :'g'), 0, 'a group''s messages never reached push_enqueue');

-- ------------------------------------------- the last admin leaves: who gets the role

-- Everybody else is banned: the longest member gets the role anyway, and it waits for her unban.
select tests.group_of(:'ida', 'Gesperrte', array[:'berit', :'clara']::uuid[]) as gl1 \gset
update public.chat_group_members set joined_at = now() - interval '2 days' where conversation_id = :'gl1' and member_id = :'clara';
update public.accounts set banned_at = now() where id in (:'berit', :'clara');
select tests.act_as(:'ida');
select lives_ok(format($$ select public.leave_group(%L) $$, :'gl1'), 'the admin leaves while the others are banned');
reset role;
select is(tests.roles(:'gl1'), 'Clara=admin Berit=member', 'the group has an admin row: the longest member, though she cannot act yet');
select is(tests.lines(:'gl1'), 'group_created:Ida group_left:Ida group_admin>Clara', 'and says so');
update public.accounts set banned_at = null where id in (:'berit', :'clara');
select tests.act_as(:'clara');
select is(public.rename_group(:'gl1', 'Entsperrt'), 'Entsperrt', 'unbanned, she is its admin at once');
reset role;

-- Everybody else has not finished a profile (Hanna's is not): the same.
select tests.group_of(:'ida', 'Unfertige', array[:'berit', :'clara']::uuid[]) as gl2 \gset
update public.profiles set completed_at = null where id in (:'berit', :'clara');
select tests.act_as(:'ida');
select lives_ok(format($$ select public.leave_group(%L) $$, :'gl2'), 'the admin leaves while the others have no finished profile');
reset role;
select is((select count(*)::int from public.chat_group_members where conversation_id = :'gl2' and role = 'admin' and left_at is null), 1, 'one of them holds the role');
update public.profiles set completed_at = now() where id in (:'berit', :'clara');

-- One eligible and one banned member who is longer in: the eligible one gets it.
select tests.group_of(:'ida', 'Gemischt', array[:'berit', :'clara']::uuid[]) as gl3 \gset
update public.chat_group_members set joined_at = now() - interval '2 days' where conversation_id = :'gl3' and member_id = :'berit';
update public.accounts set banned_at = now() where id = :'berit';
select tests.act_as(:'ida');
select public.leave_group(:'gl3');
reset role;
select is(tests.roles(:'gl3'), 'Clara=admin Berit=member', 'an eligible member before a longer one who cannot act');
update public.accounts set banned_at = null where id = :'berit';

-- A dormant admin is an admin: nothing is promoted twice.
select tests.group_of(:'ida', 'Zwei', array[:'berit', :'clara']::uuid[]) as gl4 \gset
select tests.act_as(:'ida');
select public.set_group_admin(:'gl4', :'berit', true);
reset role;
update public.accounts set banned_at = now() where id in (:'berit', :'clara');
select tests.act_as(:'ida');
select public.leave_group(:'gl4');
reset role;
select is(tests.roles(:'gl4'), 'Berit=admin Clara=member', 'with every other member banned and one of them admin already, nobody else is made one');
select is(tests.lines(:'gl4'), 'group_created:Ida group_admin:Ida>Berit group_left:Ida', 'and no line');
update public.accounts set banned_at = null where id in (:'berit', :'clara');

-- ------------------------------------------- a member who hid herself after she was in

select tests.member('Hedda') as hedda \gset
select set_config('request.jwt.claims', '', true);
update public.accounts set role = 'admin' where id = :'hedda';
select tests.connect(:'ida', :'hedda') \gset
select tests.group_of(:'ida', 'Versteck', array[:'berit', :'hedda']::uuid[]) as gh2 \gset
select tests.act_as(:'hedda');
select public.send_message(:'gh2', 'Ich bin Hedda', gen_random_uuid());
reset role;
select tests.act_as(:'berit');
select is(tests.names(:'gh2'), 'Berit,Hedda,Ida', 'a member who is not hidden is in the list');
reset role;
update public.accounts set hidden = true where id = :'hedda';
select tests.act_as(:'berit');
select is(tests.names(:'gh2'), 'Berit,Ida', 'hidden after she was in: no row, no name and no face for the others (as in the Feed''s joiners)');
select is(public.group_info(:'gh2') ->> 'member_count', '2', 'the count is what Berit sees');
select is(tests.thread(:'gh2'), '[group_created]', 'and her words are not read by them (as her Feed comments are not)');
reset role;
select tests.act_as(:'hedda');
select is(tests.names(:'gh2'), 'Berit,Hedda,Ida', 'she still sees the group and herself');
select is(tests.thread(:'gh2'), '[group_created] | Ich bin Hedda', 'and her own words');
select lives_ok(format($$ select public.send_message(%L, 'Noch da', gen_random_uuid()) $$, :'gh2'), 'and writes: the group was hers before');
reset role;
update public.accounts set hidden = false where id = :'hedda';
select tests.act_as(:'berit');
select is(tests.names(:'gh2'), 'Berit,Hedda,Ida', 'shown again: back in the list');
select is(tests.thread(:'gh2'), '[group_created] | Ich bin Hedda | Noch da', 'with her words');
reset role;

-- A hidden member is the stand-in only when nobody the others can see is left.
select tests.group_of(:'ida', 'Verborgene Spitze', array[:'hedda', :'clara']::uuid[]) as gl5 \gset
select tests.group_of(:'ida', 'Nur Verborgene', array[:'hedda', :'clara']::uuid[]) as gl6 \gset
update public.chat_group_members set joined_at = now() - interval '3 days' where conversation_id = :'gl5' and member_id = :'hedda';
update public.accounts set hidden = true where id = :'hedda';
select tests.act_as(:'ida');
select public.leave_group(:'gl5');
reset role;
select is(tests.roles(:'gl5'), 'Clara=admin Hedda=member', 'the admin leaves: not the longer member nobody else can see, the one they can');

update public.accounts set banned_at = now() where id = :'clara';
select tests.act_as(:'ida');
select public.leave_group(:'gl6');
reset role;
select is(tests.roles(:'gl6'), 'Hedda=admin Clara=member', 'with nobody else eligible the hidden member who can act is made admin');
select tests.act_as(:'hedda');
select is(public.rename_group(:'gl6', 'Hedda führt'), 'Hedda führt', 'and acts as such at once (hiding takes nobody out of her groups)');
reset role;
update public.accounts set banned_at = null where id = :'clara';
update public.accounts set hidden = false where id = :'hedda';

-- ------------------------------------------- a member's account goes (G2 finishes this)

select tests.member('Zoe') as zoe \gset
select tests.connect(:'ida', :'zoe') \gset
select tests.group_of(:'ida', 'Abschied', array[:'berit', :'zoe']::uuid[]) as gz \gset
select tests.act_as(:'zoe');
select public.send_message(:'gz', 'Tschüss', gen_random_uuid());
reset role;
select lives_ok(format($$ delete from auth.users where id = %L $$, :'zoe'), 'a member deletes her account while she is in a group');
select is((select count(*)::int from public.chat_group_members where conversation_id = :'gz' and member_id = :'zoe'), 0, 'her membership goes with her');
select tests.act_as(:'ida');
select is(tests.thread(:'gz'), '[group_created] | Tschüss', 'her message stays for the others, with no sender („Gelöschtes Mitglied“)');
select is((select count(*)::int from public.conversation_messages(:'gz', null, 50) where sender_id is null and kind = 'text'), 1, 'anonymised');
reset role;

-- ------------------------------------------------ open to every registered member (D1)

select tests.member('Nora') as nora \gset
select tests.member('Oskar') as oskar \gset
select tests.member('Pia') as pia \gset
select tests.member('Quinn') as quinn \gset
select tests.member('Rolf') as rolf \gset
select tests.member('Sven') as sven \gset
select tests.member('Rina') as rina \gset
select tests.member('Ute') as ute \gset
select tests.member('Vera') as vera \gset
select tests.member('Tina', false) as tina \gset
select set_config('request.jwt.claims', '', true);
update public.accounts set role = 'admin', hidden = true where id = :'rina';
update public.accounts set banned_at = now() where id = :'sven';
-- Nora has no connection to any of them. Quinn blocks Nora; Nora blocks Rolf.
select tests.act_as(:'quinn');
select public.block_member(:'nora');
reset role;
select tests.act_as(:'nora');
select public.block_member(:'rolf');
reset role;

select tests.act_as(:'nora');
select public.create_group('Offen', array[:'oskar', :'pia']::uuid[], gen_random_uuid()) as open1 \gset
reset role;
select is(tests.roles(:'open1'), 'Nora=admin Oskar=member Pia=member', 'a visible stranger is added by create_group');

select tests.act_as(:'nora');
select throws_ok(format($$ select public.create_group('Blockiert', array[%L, %L]::uuid[], gen_random_uuid()) $$, :'oskar', :'quinn'),
  'group_not_connected', 'a group cannot be started with one who blocked her');
select throws_ok(format($$ select public.create_group('Blockiert', array[%L, %L]::uuid[], gen_random_uuid()) $$, :'oskar', :'rolf'),
  'group_not_connected', 'nor with one she blocked');
select throws_ok(format($$ select public.create_group('Gesperrt', array[%L, %L]::uuid[], gen_random_uuid()) $$, :'oskar', :'sven'),
  'group_not_connected', 'nor with a banned member');
select throws_ok(format($$ select public.create_group('Versteckt', array[%L, %L]::uuid[], gen_random_uuid()) $$, :'oskar', :'rina'),
  'group_not_connected', 'nor with a hidden one');
select throws_ok(format($$ select public.create_group('Unfertig', array[%L, %L]::uuid[], gen_random_uuid()) $$, :'oskar', :'tina'),
  'group_not_connected', 'nor with an unfinished profile');
select is(public.add_group_members(:'open1', array[:'ute']::uuid[]), 1, 'a visible stranger is added by add_group_members');
select throws_ok(format($$ select public.add_group_members(%L, array[%L]::uuid[]) $$, :'open1', :'quinn'),
  'group_not_connected', 'not one who blocked her');
select throws_ok(format($$ select public.add_group_members(%L, array[%L]::uuid[]) $$, :'open1', :'rolf'),
  'group_not_connected', 'not one she blocked');
select throws_ok(format($$ select public.add_group_members(%L, array[%L]::uuid[]) $$, :'open1', :'sven'),
  'group_not_connected', 'not a banned member');
select throws_ok(format($$ select public.add_group_members(%L, array[%L]::uuid[]) $$, :'open1', :'rina'),
  'group_not_connected', 'not a hidden one');
select throws_ok(format($$ select public.add_group_members(%L, array[%L]::uuid[]) $$, :'open1', :'tina'),
  'group_not_connected', 'not an unfinished profile');
reset role;
select is(tests.roles(:'open1'), 'Nora=admin Oskar=member Pia=member Ute=member', 'Ute is in too');

select tests.act_as(:'nora');
select is((select count(*)::int from public.addable_members() a where a.id in (:'oskar', :'pia', :'ute')),
  3, 'addable_members lists the visible strangers');
select is((select count(*)::int from public.addable_members() a where a.id in (:'nora', :'quinn', :'rolf', :'sven', :'rina', :'tina')),
  0, 'without herself, the blocked both ways, the banned, the hidden and the unfinished');
select is((select array_agg(id) from public.addable_members()),
  (select array_agg(id order by name, id) from public.addable_members()),
  'ordered by name, then id');
select is((select row(a.id, a.name, a.avatar_path, a.updated_at)::text from public.addable_members() a where a.id = :'oskar'),
  (select row(p.id, p.name, p.avatar_path, p.updated_at)::text from public.profiles p where p.id = :'oskar'),
  'the row is id, name, avatar_path and updated_at');
reset role;

select tests.act_as(:'tina');
select throws_ok($$ select * from public.addable_members() $$, 'group_not_allowed', 'an unfinished profile cannot list addable members');
reset role;
select tests.act_as(:'sven');
select throws_ok($$ select * from public.addable_members() $$, 'group_not_allowed', 'a banned member neither');
reset role;
select set_config('request.jwt.claims', '', true);
update public.accounts set role = 'admin', hidden = true where id = :'nora';
select tests.act_as(:'nora');
select is((select count(*)::int from public.addable_members() a where a.id = :'oskar'), 1,
  'a hidden Orga admin lists the members she may add');
select is(public.add_group_members(:'open1', array[:'vera']::uuid[]), 1, 'and adds a visible member');
reset role;
select is(tests.roles(:'open1'), 'Nora=admin Oskar=member Pia=member Ute=member Vera=member', 'Vera is in too');
select set_config('request.jwt.claims', '', true);
update public.accounts set role = 'member', hidden = false where id = :'nora';
select tests.act_as(null);
select throws_ok($$ select * from public.addable_members() $$, 'not_signed_in', 'nobody signed in lists nobody');
reset role;
set local role anon;
select throws_ok($$ select * from public.addable_members() $$, '42501', null, 'anon cannot call addable_members');
reset role;

-- ------------------------------------------------------------- grants and form

reset role;
select is(
  (select coalesce(string_agg(p.proname, ', ' order by p.proname), 'none')
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('group_member_active', 'group_active_role', 'group_visible_members', 'group_messages_readable',
                        'group_system_line', 'group_lock', 'group_may_add', 'group_recipients', 'group_changed', 'group_stand_in', 'group_invitees', 'group_invitation_changed')
      and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))),
  'none', 'the group helpers are internal: neither a member nor anon may call them');
select is(
  (select string_agg(w.name, ', ' order by w.name)
     from (values ('create_group'), ('add_group_members'), ('remove_group_member'), ('leave_group'), ('rename_group'),
                  ('set_group_admin'), ('group_info'), ('conversation_writable'), ('conversation_message'),
                  ('conversation_reactions'), ('addable_members')) w(name)
    where not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                       where n.nspname = 'public' and p.proname = w.name
                         and has_function_privilege('authenticated', p.oid, 'execute')
                         and not has_function_privilege('anon', p.oid, 'execute'))),
  null, 'every group function a member calls is hers and not anon''s');
select is(
  (select coalesce(string_agg(p.proname, ', ' order by p.proname), 'none')
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('group_member_active', 'group_active_role', 'group_visible_members', 'group_messages_readable',
                        'group_system_line', 'group_lock', 'group_may_add', 'conversation_writable', 'conversation_message',
                        'conversation_reactions', 'conversation_messages', 'addable_members', 'create_group', 'add_group_members',
                        'remove_group_member', 'leave_group', 'rename_group', 'set_group_admin', 'group_info', 'mark_read',
                        'post_message', 'share_phone', 'chat_media_readable', 'chat_media_writable', 'message_reaction_allowed',
                        'messages_push', 'messages_broadcast_new', 'message_reactions_broadcast', 'conversation_departed',
                        'group_recipients', 'group_changed', 'group_stand_in', 'inbox', 'inbox_summary', 'profiles_before_delete',
                        'export_my_data', 'ban_member', 'unban_member')
      and not (coalesce(p.proconfig, '{}') @> array['search_path=public, pg_catalog']::text[])),
  'none', 'every function carries its own search_path');
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname in ('chat_groups', 'chat_group_members') and c.relrowsecurity),
  2, 'row level security is on for both tables');

select ok(has_function_privilege('authenticated', 'public.addable_members()', 'execute')
          and not has_function_privilege('anon', 'public.addable_members()', 'execute'),
  'addable_members is for a member, not for a visitor');

select * from finish();
rollback;
