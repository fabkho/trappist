-- Group chats in the inbox (docs/plans/groups.md, package G2):
--   supabase test db
--
-- inbox() lists the groups she is an active member of beside the 1:1 conversations, by the last line she may read: kind,
-- title, picture, the call's book cover, two faces, the members she sees, the last line with its sender's first name,
-- unread after her cursor (not hers, no system lines, only senders she may see), muted. A muted group keeps its count in
-- its row and lights nothing (unread_total, inbox_summary). A group she left, was removed from or cannot enter (banned)
-- is not in it.

begin;
select plan(66);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('GROUPSIN', 'group tests', 200);

create or replace function tests.member(p_name text, p_complete boolean default true)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          lower(p_name) || '-' || v_id || '@example.com',
          jsonb_build_object('terms_accepted', true, 'invite_code', 'GROUPSIN', 'name', p_name),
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


grant usage on schema tests to authenticated;
grant execute on all functions in schema tests to authenticated;

-- The row of a conversation in the caller's inbox, one field of it.
create or replace function tests.row(p_conv uuid, p_field text)
returns text language sql as $$
  select e ->> p_field from jsonb_array_elements(public.inbox() -> 'conversations') e where e ->> 'conversation_id' = p_conv::text;
$$;
create or replace function tests.order_of()
returns text language sql as $$
  select string_agg(coalesce(e ->> 'title', e ->> 'name'), ', ' order by o) filter (where o <= 2) from jsonb_array_elements(public.inbox() -> 'conversations') with ordinality t(e, o);
$$;
grant execute on all functions in schema tests to authenticated;

select tests.member('Ida Test') as ida \gset
select tests.member('Berit Test') as berit \gset
select tests.member('Clara Test') as clara \gset
select tests.member('Dora Test') as dora \gset
select tests.member('Fay Test') as fay \gset
select tests.connect(:'ida', :'berit') as c_ib \gset
select tests.connect(:'ida', :'clara') \gset
select tests.connect(:'ida', :'dora') \gset
select tests.connect(:'berit', :'clara') \gset

select tests.act_as(:'ida');
select public.create_group('Krimi-Runde', array[:'berit', :'clara']::uuid[], gen_random_uuid()) as g \gset
reset role;
select tests.act_as(:'berit');
select public.send_message(:'g', 'b1', gen_random_uuid());
reset role;
select tests.act_as(:'clara');
select public.send_message(:'g', 'c1 vom Land', gen_random_uuid());
reset role;

-- ------------------------------------------------------------------ the row

select tests.act_as(:'ida');
select is(tests.row(:'g', 'kind'), 'group', 'a group is a row of the inbox, kind group');
select is(tests.row(:'g', 'title'), 'Krimi-Runde', 'with its title');
select is(tests.row(:'g', 'member_count'), '3', 'the members she sees, herself included');
select is(tests.row(:'g', 'unread'), '2', 'two unread: the two messages after her cursor (the line is none, her cursor starts at joining)');
select is(tests.row(:'g', 'last_body'), 'c1 vom Land', 'the last line');
select is(tests.row(:'g', 'last_sender_name'), 'Clara', 'with its sender''s first name');
select is(tests.row(:'g', 'last_mine'), 'false', 'not hers');
select is(tests.row(:'g', 'muted'), 'false', 'not muted');
select is(tests.row(:'g', 'photo_path'), null, 'no picture yet');
select is(tests.row(:'g', 'book_cover'), null, 'no call''s book');
select is((select string_agg(f ->> 'name', ', ' order by f ->> 'name')
             from jsonb_array_elements((select e -> 'faces' from jsonb_array_elements(public.inbox() -> 'conversations') e where e ->> 'conversation_id' = :'g')) f),
  'Berit Test, Clara Test', 'two faces: the others, never herself');
select is(public.inbox() -> 'invitations', '[]'::jsonb, 'the seam for a call''s invitations (G6) is an empty list');
select is(tests.row(:'c_ib', 'kind'), 'direct', 'a 1:1 row says so');
select is(tests.row(:'c_ib', 'name'), 'Berit Test', 'and keeps its fields');
select is((select unread_total from public.inbox_summary()), 2, 'the tab''s count: the group''s two');
select is((select unread_conversations from public.inbox_summary()), 1, 'in one conversation');
select is((public.inbox() ->> 'unread_total')::int, 2, 'inbox() says the same');
reset role;

-- ------------------------------------------------------------ order, with 1:1

select tests.act_as(:'berit');
select public.send_message(:'c_ib', 'nur zu zweit', gen_random_uuid());
reset role;
select tests.act_as(:'ida');
select is(tests.order_of(), 'Berit Test, Krimi-Runde', 'by the last line, the 1:1 and the group together: the 1:1 is newer');
select is((select unread_total from public.inbox_summary()), 3, 'and its unread joins the count');
reset role;
select tests.act_as(:'clara');
select public.send_message(:'g', 'noch ein Satz', gen_random_uuid());
reset role;
select tests.act_as(:'ida');
select is(tests.order_of(), 'Krimi-Runde, Berit Test', 'now the group is first');
reset role;

-- ---------------------------------------------- the cursor, her own and the lines

select tests.act_as(:'ida');
select is(tests.row(:'g', 'unread'), '3', 'three unread');
select public.mark_read(:'g');
select is(tests.row(:'g', 'unread'), '0', 'her cursor read them all');
select is((select unread_total from public.inbox_summary()), 1, 'the tab keeps the 1:1''s one');
select public.send_message(:'g', 'ich selbst', gen_random_uuid());
select is(tests.row(:'g', 'unread'), '0', 'her own message is no unread');
select is(tests.row(:'g', 'last_mine'), 'true', 'and is the last line, hers');
reset role;

select tests.act_as(:'ida');
select is(public.add_group_members(:'g', array[:'dora']::uuid[]), 1, 'a system line in the group');
select is(tests.row(:'g', 'last_kind'), 'system', 'it is the last line');
select is(tests.row(:'g', 'last_body'), 'group_added', 'by its key');
select is(tests.row(:'g', 'last_actor_name') || ' > ' || tests.row(:'g', 'last_subject_name'), 'Ida > Dora', 'with the first names of who did what to whom');
select is(tests.row(:'g', 'unread'), '0', 'a system line is no unread');
select is(tests.row(:'g', 'member_count'), '4', 'and the count has moved');
reset role;

-- ------------------------------------------------- muted: counted in the row only

update public.chat_group_members set muted_until = 'infinity' where conversation_id = :'g' and member_id = :'ida';
select tests.act_as(:'berit');
select public.send_message(:'g', 'b2', gen_random_uuid());
reset role;
select tests.act_as(:'ida');
select is(tests.row(:'g', 'muted'), 'true', 'muted for always');
select is(tests.row(:'g', 'unread'), '1', 'its unread still shows in its row');
select is((select unread_total from public.inbox_summary()), 1, 'but lights nothing: the tab counts the 1:1 only');
select is((public.inbox() ->> 'unread_total')::int, 1, 'inbox() too');
select is((select unread_conversations from public.inbox_summary()), 1, 'and counts one conversation');
reset role;
update public.chat_group_members set muted_until = now() + interval '8 hours' where conversation_id = :'g' and member_id = :'ida';
select tests.act_as(:'ida');
select is(tests.row(:'g', 'muted'), 'true', 'muted for 8 hours');
reset role;
update public.chat_group_members set muted_until = now() - interval '1 minute' where conversation_id = :'g' and member_id = :'ida';
select tests.act_as(:'ida');
select is(tests.row(:'g', 'muted'), 'false', 'a mute that has run out is none');
select is((select unread_total from public.inbox_summary()), 2, 'and the group counts again');
reset role;
update public.chat_group_members set muted_until = null where conversation_id = :'g' and member_id = :'ida';

-- ------------------------------------------------------ blocked senders: not counted

select tests.act_as(:'ida');
select public.block_member(:'berit');
select is(tests.row(:'g', 'unread'), '0', 'a member she blocked: her message is no unread (b2)');
select is(tests.row(:'g', 'last_body'), 'group_added', 'nor the last line: the one before it');
select is(tests.row(:'g', 'member_count'), '3', 'nor is she counted');
select is((select string_agg(f ->> 'name', ', ' order by f ->> 'name')
             from jsonb_array_elements((select e -> 'faces' from jsonb_array_elements(public.inbox() -> 'conversations') e where e ->> 'conversation_id' = :'g')) f),
  'Clara Test, Dora Test', 'nor does she show as a face');
select public.unblock_member(:'berit');
select is(tests.row(:'g', 'unread'), '1', 'unblocked: it all comes back');
reset role;

-- ------------------------------------------------------------ window and cursor of a late joiner

select tests.act_as(:'dora');
select is(tests.row(:'g', 'unread'), '1', 'Dora, added before b2 and reading nothing yet: b2 only (since_join, the earlier ones are not hers)');
select public.mark_read(:'g');
reset role;
select tests.act_as(:'clara');
select public.send_message(:'g', 'c3', gen_random_uuid());
reset role;
select tests.act_as(:'dora');
select is(tests.row(:'g', 'unread'), '1', 'and c3 after the cursor');
reset role;

-- ------------------------------------------------- a call's group: the book's cover

update public.chat_groups set book = jsonb_build_object('title', 'Effi Briest', 'cover', 'books/' || repeat('a', 32) || '.jpg')
 where conversation_id = :'g';
select tests.act_as(:'ida');
select is(tests.row(:'g', 'book_cover'), 'books/' || repeat('a', 32) || '.jpg', 'a call''s group says its book''s cover');
reset role;

-- ----------------------------------------------- left, removed, banned: no row

select tests.act_as(:'clara');
select is(tests.row(:'g', 'title'), 'Krimi-Runde', 'Clara has the group');
select public.leave_group(:'g');
select is(tests.row(:'g', 'title'), null, 'she left: it is gone from her list');
select is((select unread_total from public.inbox_summary()), 0, 'and from her count');
reset role;
select tests.act_as(:'ida');
select public.remove_group_member(:'g', :'dora');
reset role;
select tests.act_as(:'dora');
select is(tests.row(:'g', 'title'), null, 'removed: gone from hers too');
select is((select unread_total from public.inbox_summary()), 0, 'and from her count');
reset role;
update public.accounts set banned_at = now() where id = :'berit';
select tests.act_as(:'berit');
select is(tests.row(:'g', 'title'), null, 'a banned member has no row (her token is refused anyway)');
reset role;
update public.accounts set banned_at = null where id = :'berit';
select tests.act_as(:'berit');
select is(tests.row(:'g', 'title'), 'Krimi-Runde', 'unbanned: it is back');
reset role;
select tests.act_as(:'fay');
select is(tests.row(:'g', 'title'), null, 'a stranger has none');
select is((select count(*)::int from jsonb_array_elements(public.inbox() -> 'conversations')), 0, 'and an empty list');
reset role;

-- ---------------------------------------------------------- a hidden member after she was in

select tests.member('Hedda Test') as hedda \gset
select set_config('request.jwt.claims', '', true);
update public.accounts set role = 'admin' where id = :'hedda';
select tests.connect(:'ida', :'hedda') \gset
select tests.act_as(:'ida');
select public.create_group('Versteck', array[:'berit', :'hedda']::uuid[], gen_random_uuid()) as gh \gset
reset role;
select tests.act_as(:'hedda');
select public.send_message(:'gh', 'ich bin hier', gen_random_uuid());
reset role;
update public.accounts set hidden = true where id = :'hedda';
select tests.act_as(:'ida');
select is(tests.row(:'gh', 'member_count'), '2', 'a member who hid herself after she was in is no member to the others');
select is(tests.row(:'gh', 'unread'), '0', 'and her words are no unread');
reset role;
select tests.act_as(:'hedda');
select is(tests.row(:'gh', 'member_count'), '3', 'she sees the group whole');
reset role;

-- ------------------------------------------------------------ the unread cap

-- A backlog of 130 messages from Berit, 20 of them system lines and 30 of Ida's own in between: the count stops at 100.
select tests.act_as(:'ida');
select public.mark_read(:'g');
reset role;
insert into public.messages (conversation_id, sender_id, kind, body, client_id, created_at)
select :'g', :'berit', 'text', 'rückstand ' || n, gen_random_uuid(), clock_timestamp() from generate_series(1, 130) n;
insert into public.messages (conversation_id, sender_id, kind, body, client_id, created_at)
select :'g', :'ida', 'text', 'eigene ' || n, gen_random_uuid(), clock_timestamp() from generate_series(1, 30) n;
select tests.act_as(:'ida');
select is(tests.row(:'g', 'unread'), '100', 'more than 100 unread: the row says 100 (100 or more)');
select is((select unread_total from public.inbox_summary()), 101,
  'the tab counts the same 100 (and the 1:1''s one)');
select public.mark_read(:'g');
select is(tests.row(:'g', 'unread'), '0', 'reading clears it, the cap does not hide the rest');
reset role;
insert into public.messages (conversation_id, sender_id, kind, body, client_id, created_at)
select :'g', :'berit', 'text', 'wenige ' || n, gen_random_uuid(), clock_timestamp() from generate_series(1, 7) n;
select tests.act_as(:'ida');
select is(tests.row(:'g', 'unread'), '7', 'below the cap it is exact');
reset role;

-- ---------------------------------------------------------- visibility (D5)

select tests.act_as(:'ida');
select is(tests.row(:'g', 'visibility'), 'private', 'a private group says private in its inbox row');
select is((select e ? 'visibility' from jsonb_array_elements(public.inbox() -> 'conversations') e
             where e ->> 'conversation_id' = :'c_ib'::text), false, 'a direct row carries no visibility');
select public.create_community('Offene Runde', 'Text', null, gen_random_uuid()) as comm \gset
select is(tests.row(:'comm', 'visibility'), 'public', 'a community says public in its inbox row');
reset role;

select * from finish();
rollback;
