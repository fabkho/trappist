-- A group from a call (docs/plans/groups.md, G6, D1, D15–D17, D24):
--   supabase test db
--
-- create_buddy_group: only the author, only with a joiner she may see (call_needs_joiner before); exactly one group with only her
-- in it as admin, the line call_group_created, history all, the book's snapshot, one group_invite push per invited joiner (a
-- switched-off joiner: no push, still invited; a blocked or banned one: neither); nobody is added by it; a second call returns
-- the same conversation and a second group for the post is refused by the unique key. Invited = joined, an open group, not a
-- member, not removed, no block with the author (each case). join_buddy_group only when invited (a stranger, a removed member, a
-- blocked one, a closed or hidden call refuse), idempotent, full at 30. dismiss_buddy_group_invite on her own row; the row leaves
-- inbox() and the dot, the invitation stays. Leaving the chat makes her invited again; taking „Ich bin dabei“ back leaves the group.
-- set_book_chat (D17): the author only; closed: invitations lapse, join refuses book_chat_closed, members still send, reopening
-- brings the invitations back without a push. The post deleted keeps the group (call_gone, link null, invitations end). The author
-- leaves: a stand-in admin and she may come back. history all. feed_book_joiners tells the author who is in the chat.

begin;
select plan(135);

create schema if not exists tests;

insert into public.invite_codes (code, label, max_uses) values ('BUDDYGROUP', 'buddy group tests', 100);

create or replace function tests.member(p_name text)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          lower(p_name) || '-' || v_id || '@example.com',
          jsonb_build_object('terms_accepted', true, 'invite_code', 'BUDDYGROUP', 'name', p_name),
          now(), now(), now());
  update public.profiles
     set birth_date = '1985-06-15', city = 'Leipzig', lat = 51.3397, lng = 12.3731, genres = array['lyrik']
   where id = v_id;
  insert into public.books (profile_id, kind, position, title) values (v_id, 'top', 1, 'Emma');
  update public.profiles set completed_at = now() where id = v_id;
  insert into public.push_subscriptions (profile_id, endpoint, p256dh, auth)
  values (v_id, 'https://push.example.test/' || v_id, repeat('B', 87), repeat('a', 22));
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

create or replace function tests.events(p_recipient uuid, p_kind text, p_conv uuid default null)
returns integer language sql security definer as $$
  select count(*)::int from public.push_events
   where recipient = p_recipient and kind = p_kind and (p_conv is null or conversation_id = p_conv);
$$;

create or replace function tests.lines(p_conv uuid, p_key text)
returns integer language sql security definer as $$
  select count(*)::int from public.messages where conversation_id = p_conv and kind = 'system' and body = p_key;
$$;

create or replace function tests.active(p_conv uuid)
returns integer language sql security definer as $$
  select count(*)::int from public.chat_group_members where conversation_id = p_conv and left_at is null;
$$;

create or replace function tests.fill(p_conv uuid, p_n integer)
returns void language plpgsql as $$
declare v_id uuid;
begin
  for i in 1..p_n loop
    v_id := tests.member('Fill ' || i);
    insert into public.chat_group_members (conversation_id, member_id, role, joined_at)
    values (p_conv, v_id, 'member', clock_timestamp());
  end loop;
end;
$$;

-- group.invitation events a member's own topic got for a call's group (follow-up: the invitation is live).
create or replace function tests.nudges(p_member uuid, p_conv uuid)
returns integer language sql security definer as $$
  select count(*)::int from realtime.messages
   where topic = 'member:' || p_member::text and event = 'group.invitation' and private
     and payload ->> 'conversation_id' = p_conv::text;
$$;

grant usage on schema tests to authenticated;
grant execute on all functions in schema tests to authenticated;

select tests.member('Mira')  as mira  \gset
select tests.member('Lena')  as lena  \gset
select tests.member('Sofia') as sofia \gset
select tests.member('Greta') as greta \gset
select tests.member('Nora')  as nora  \gset
select tests.member('Hanna') as hanna \gset
select tests.member('Clara') as clara \gset
select tests.member('Dora')  as dora  \gset
select tests.member('Olga')  as olga  \gset
update public.accounts set role = 'admin' where id = :'olga';

-- ------------------------------------------------------------------ before anybody is dabei

select tests.act_as(:'mira');
select public.create_post(gen_random_uuid(), 'book', 'all', null, null, null,
  '{"status":"buddy","title":"Effi Briest","author":"Theodor Fontane"}') as post \gset
select throws_ok(format($$ select public.create_buddy_group(%L) $$, :'post'), '23514', 'call_needs_joiner',
  'nobody is dabei: no group (call_needs_joiner)');
select public.create_post(gen_random_uuid(), 'book', 'all', null, null, null, '{"status":"reading","title":"Emma"}') as reading \gset
select throws_ok(format($$ select public.create_buddy_group(%L) $$, :'reading'), 'P0002', 'feed_post_unavailable',
  'a post that is no call: no group');
reset role;

select tests.act_as(:'lena');
select public.join_book_read(:'post');
select is((public.feed_book(:'post') ->> 'group_id') is null and (public.feed_book(:'post') ->> 'invited') = 'false', true,
  'no group yet: no group_id, not invited');
select throws_ok(format($$ select public.join_buddy_group(%L) $$, :'post'), '23514', 'group_unavailable', 'and nothing to join');
select throws_ok(format($$ select public.create_buddy_group(%L) $$, :'post'), 'P0002', 'feed_post_unavailable',
  'a joiner does not create the group: only the author');
reset role;
select tests.act_as(:'dora');
select throws_ok(format($$ select public.create_buddy_group(%L) $$, :'post'), 'P0002', 'feed_post_unavailable',
  'nor does a stranger');
reset role;

select tests.act_as(:'sofia'); select public.join_book_read(:'post'); reset role;
select tests.act_as(:'greta'); select public.join_book_read(:'post'); reset role;
select tests.act_as(:'nora');  select public.join_book_read(:'post'); reset role;
select tests.act_as(:'hanna'); select public.join_book_read(:'post'); reset role;
-- Sofia keeps her switch „Nachrichten in Gruppen“ off: no push, but invited all the same.
select tests.act_as(:'sofia'); select public.set_notification_prefs(p_groups := false); reset role;
-- Mira blocked Nora after her join; Hanna was banned after hers.
select tests.act_as(:'mira'); select public.block_member(:'nora'); reset role;
update public.accounts set banned_at = now() where id = :'hanna';

-- ------------------------------------------------------------------ the creation

select tests.act_as(:'mira');
select is(public.feed_book(:'post') ->> 'join_count', '3', 'Mira sees three dabei (not the blocked, not the banned)');
select is(jsonb_array_length(public.feed_book_joiners(:'post')), 3, 'in the list too');
select is((public.feed_book_joiners(:'post') -> 0) ? 'in_chat', false, 'no group yet: „im Chat“ has nothing to say');
select public.create_buddy_group(:'post') as g \gset
reset role;

select is((select count(*)::int from public.chat_groups where source_post_id = :'post'), 1, 'exactly one group for the call');
select is((select count(*)::int from public.conversations where id = :'g' and kind = 'group'), 1, 'a conversation of kind group');
select is(tests.active(:'g'), 1, 'only the author is in it after the creation (nobody is added)');
select is((select role from public.chat_group_members where conversation_id = :'g' and member_id = :'mira'), 'admin', 'as admin');
select is((select history from public.chat_groups where conversation_id = :'g'), 'all', 'history all (D2)');
select is((select title from public.chat_groups where conversation_id = :'g'), 'Effi Briest', 'the group is named for the book');
select is((select book ->> 'author' from public.chat_groups where conversation_id = :'g'), 'Theodor Fontane', 'the book is a snapshot');
select is((select created_by from public.chat_groups where conversation_id = :'g'), :'mira'::uuid, 'made by her');
select is(tests.lines(:'g', 'call_group_created'), 1, 'the first line is call_group_created');
select is((select actor_id from public.messages where conversation_id = :'g' and body = 'call_group_created'), :'mira'::uuid, 'with her as the actor');

select is(tests.events(:'lena', 'group_invite', :'g'), 1, 'Lena gets one group_invite push');
select is(tests.events(:'greta', 'group_invite', :'g'), 1, 'Greta too');
select is(tests.events(:'sofia', 'group_invite', :'g'), 0, 'Sofia switched „Nachrichten in Gruppen“ off: no push');
select is(tests.events(:'nora', 'group_invite', :'g') + tests.events(:'hanna', 'group_invite', :'g'), 0, 'no push to the blocked or the banned');
select is(tests.nudges(:'lena', :'g'), 1, 'Lena''s open app hears group.invitation (live, no read needed)');
select is(tests.nudges(:'greta', :'g'), 1, 'Greta''s too');
select is(tests.nudges(:'sofia', :'g'), 1, 'also a joiner who switched push off: the nudge is no push');
select is(tests.nudges(:'mira', :'g') + tests.nudges(:'nora', :'g') + tests.nudges(:'hanna', :'g'), 0,
  'the author, and a blocked or banned joiner, hear nothing');
select is(tests.events(:'mira', 'group_invite', :'g') + tests.events(:'dora', 'group_invite', :'g'), 0, 'none to the author or to somebody who is not dabei');

-- the first buddy read (G11): exactly one, with the call's book and no chapters yet, made with the group
select is((select count(*)::int from public.buddy_reads where conversation_id = :'g'), 1, 'the creation makes exactly one buddy read');
select is((select row(source_post_id, book_title, book_author, status, chapters_from, created_by)::text
             from public.buddy_reads where conversation_id = :'g'),
  row(:'post'::uuid, 'Effi Briest', 'Theodor Fontane', 'active', null::text, :'mira'::uuid)::text,
  'with the call''s book, the call, her as its creator, active and not divided');
select is((select count(*)::int from public.buddy_read_chapters c join public.buddy_reads b on b.id = c.buddy_read_id
            where b.conversation_id = :'g'), 0, 'without chapters: the admins divide it');
select is((select count(*)::int from public.messages where conversation_id = :'g' and body = 'buddy_read_started'), 0,
  'and no „gestartet“ line: the creation''s own line says it');
select is((select post_id from public.push_events where recipient = :'lena' and kind = 'group_invite'), :'post'::uuid, 'the push carries the call (the tap opens it)');
select is((select count(*)::int from public.push_events where kind = 'group_message' and conversation_id = :'g'), 0, 'the opening line is no group_message');

select tests.act_as(:'mira');
select is(public.create_buddy_group(:'post'), :'g'::uuid, 'a second tap returns the same conversation');
reset role;
select is((select count(*)::int from public.chat_groups where source_post_id = :'post'), 1, 'still one group');
select is((select count(*)::int from public.buddy_reads where source_post_id = :'post'), 1, 'and still one buddy read');
select is(tests.events(:'lena', 'group_invite', :'g'), 1, 'and no second push');
select throws_ok(format($$ with c as (insert into public.conversations (kind) values ('group') returning id)
                          insert into public.chat_groups (conversation_id, title, history, source_post_id)
                          select id, 'Zweite', 'all', %L from c $$, :'post'), '23505', null,
  'the unique key refuses a second group for the post');

-- ------------------------------------------------------------------ the derived invitation

select tests.act_as(:'lena');
select is(public.feed_book(:'post') ->> 'group_id', :'g', 'Lena sees the group');
select is(public.feed_book(:'post') ->> 'invited', 'true', 'she is invited (joined, open group)');
select is(public.feed_book(:'post') ->> 'in_group', 'false', 'not in yet');
select is(public.feed_book(:'post') ->> 'group_open', 'true', 'the group is open');
select is(jsonb_array_length(public.inbox() -> 'invitations'), 1, 'inbox() lists the invitation');
select is(public.inbox() -> 'invitations' -> 0 ->> 'book_title', 'Effi Briest', 'with the book');
select is(public.inbox() -> 'invitations' -> 0 ->> 'author_name', 'Mira', 'and who opened it');
select is((select open_invitations from public.inbox_summary()), 1, 'the tab''s dot counts it');
select is(public.preview_buddy_group(:'post') ->> 'title', 'Effi Briest', 'the prompt''s content is there');
select is(public.preview_buddy_group(:'post') ->> 'member_count', '0', 'nobody else is in yet (the author is named, not counted)');
reset role;
select tests.act_as(:'sofia');
select is(public.feed_book(:'post') ->> 'invited', 'true', 'Sofia (switch off) is invited all the same');
reset role;
select tests.act_as(:'dora');
select is(public.feed_book(:'post') ->> 'invited', 'false', 'somebody who is not dabei is not invited');
select is(jsonb_array_length(public.inbox() -> 'invitations'), 0, 'no row for her');
select is(public.preview_buddy_group(:'post'), null, 'no prompt either');
select throws_ok(format($$ select public.join_buddy_group(%L) $$, :'post'), '23514', 'book_join_first',
  'a stranger cannot join (Tippe zuerst auf „Ich bin dabei“)');
reset role;
select tests.act_as(:'nora');
select throws_ok(format($$ select public.join_buddy_group(%L) $$, :'post'), 'P0002', 'feed_post_unavailable',
  'a member blocked by the author cannot join');
select is((select open_invitations from public.inbox_summary()), 0, 'and has no invitation (no dot)');
reset role;
select tests.act_as(:'hanna');
select is((select open_invitations from public.inbox_summary()), 0, 'a banned one has no invitation either');
reset role;

-- „Nicht jetzt“ and joining.
select tests.act_as(:'sofia');
select public.dismiss_buddy_group_invite(:'post');
select is(jsonb_array_length(public.inbox() -> 'invitations'), 0, 'dismissed: the row leaves inbox()');
select is((select open_invitations from public.inbox_summary()), 0, 'and the dot');
select is(public.feed_book(:'post') ->> 'invited', 'true', 'the invitation itself stays: the button on the call');
reset role;
select is((select chat_dismissed_at is not null from public.feed_book_joins where post_id = :'post' and account_id = :'sofia'), true,
  'the one stored bit is on her own row');
select tests.act_as(:'dora');
select lives_ok(format($$ select public.dismiss_buddy_group_invite(%L) $$, :'post'), 'dismissing without a join row is fine');
reset role;
select is((select count(*)::int from public.feed_book_joins where post_id = :'post' and chat_dismissed_at is not null), 1,
  'and changes nobody''s row');

select tests.act_as(:'lena');
select is(public.join_buddy_group(:'post'), :'g'::uuid, 'Lena joins');
select is(public.join_buddy_group(:'post'), :'g'::uuid, 'idempotent');
select is(public.feed_book(:'post') ->> 'in_group', 'true', 'she is in');
select is(public.feed_book(:'post') ->> 'invited', 'false', 'no longer invited');
select is(jsonb_array_length(public.inbox() -> 'invitations'), 0, 'her row is gone from inbox()');
reset role;
select is(tests.active(:'g'), 2, 'two in the group');
select is(tests.lines(:'g', 'group_joined'), 1, 'one „ist dazugekommen“ (once, not twice)');
select is((select subject_id from public.messages where conversation_id = :'g' and body = 'group_joined'), :'lena'::uuid, 'about Lena');
select is(tests.events(:'lena', 'group_added', :'g'), 0, 'a join is no „hinzugefügt“');

select tests.act_as(:'mira');
select is((select (j ->> 'in_chat')::boolean from jsonb_array_elements(public.feed_book_joiners(:'post')) j where j ->> 'name' = 'Lena'), true,
  'Mira sees Lena „im Chat“');
select is((select (j ->> 'in_chat')::boolean from jsonb_array_elements(public.feed_book_joiners(:'post')) j where j ->> 'name' = 'Greta'), false,
  'and Greta is not (the app marks nobody)');
select public.send_message(:'g', 'Wer fängt an?', gen_random_uuid());
reset role;
select tests.act_as(:'greta');
select is((public.feed_book_joiners(:'post') -> 0) ? 'in_chat', false, 'a joiner never learns who is in');
select public.join_buddy_group(:'post');
select is((select count(*)::int from public.conversation_messages(:'g', null, 50) where body = 'Wer fängt an?'), 1,
  'a later member reads what was said before her (history all)');
reset role;

-- Leaving the chat makes her invited again; leaving the read leaves the group.
select tests.act_as(:'lena');
select public.leave_group(:'g');
select is(public.feed_book(:'post') ->> 'invited', 'true', 'Lena left the chat: invited again (the button brings her back)');
select is(public.feed_book(:'post') ->> 'joined', 'true', 'she is still dabei');
select is(jsonb_array_length(public.inbox() -> 'invitations'), 0, 'but no row returns in Friends (she answered)');
select is(public.join_buddy_group(:'post'), :'g'::uuid, 'she comes back');
select is(public.leave_book_read(:'post') ->> 'joined', 'false', 'taking „Ich bin dabei“ back');
select is(public.feed_book(:'post') ->> 'in_group', 'false', 'leaves the group');
select is(public.feed_book(:'post') ->> 'invited', 'false', 'and she is not invited (not joined)');
reset role;
select is(tests.lines(:'g', 'group_left'), 2, 'two „hat die Gruppe verlassen“ lines in all');
select tests.act_as(:'lena');
select public.join_book_read(:'post');
select is(public.feed_book(:'post') ->> 'invited', 'true', 'a late „Ich bin dabei“: invited at once (the prompt)');
select is(public.preview_buddy_group(:'post') ->> 'member_count', '1', 'the prompt counts who is in (Greta; the author is named)');
select is(public.join_buddy_group(:'post'), :'g'::uuid, 'she joins from the prompt');
reset role;
select is(tests.events(:'lena', 'group_invite', :'g'), 1, 'the later joiner got no new push');

-- A removed member is not invited and cannot come back herself.
select tests.act_as(:'mira');
select public.remove_group_member(:'g', :'lena');
reset role;
select tests.act_as(:'lena');
select is(public.feed_book(:'post') ->> 'invited', 'false', 'removed by an admin: not invited');
select is(public.feed_book(:'post') ->> 'in_group', 'false', 'not in');
select is(public.feed_book(:'post') ->> 'group_open', 'true', 'the group is open (the app words „removed“ from this)');
select throws_ok(format($$ select public.join_buddy_group(%L) $$, :'post'), '23514', 'book_chat_removed', 'she cannot join again');
reset role;

-- A block made after the join (Sofia has not joined the chat yet).
select tests.act_as(:'sofia');
select public.block_member(:'mira');
select is(public.feed_book(:'post'), null, 'a block with the author: the call is gone for her');
select throws_ok(format($$ select public.join_buddy_group(%L) $$, :'post'), 'P0002', 'feed_post_unavailable', 'and she cannot join');
select is((select open_invitations from public.inbox_summary()), 0, 'no invitation, no dot');
select public.unblock_member(:'mira');
select is(public.feed_book(:'post') ->> 'invited', 'true', 'the block lifted: invited again');
reset role;

-- A joiner after the group exists is invited at once and hears it on her other devices.
select tests.act_as(:'clara');
select public.join_book_read(:'post');
reset role;
select is(tests.nudges(:'clara', :'g'), 1, 'Clara says „Ich bin dabei“ to a call that has a group: she is invited, her devices hear it');
select is(tests.nudges(:'lena', :'g'), 2, 'Lena''s own join of the read did the same (creation + this)');
select is(tests.nudges(:'dora', :'g'), 0, 'somebody who is not dabei hears nothing');

-- ------------------------------------------------------------------ closing the door (D17)

select tests.act_as(:'sofia');
select throws_ok(format($$ select public.set_book_chat(%L, false) $$, :'post'), '23514', 'book_chat_author_only', 'only the author closes it');
reset role;
select tests.act_as(:'mira');
select is(public.set_book_chat(:'post', false), false, 'Mira closes the chat for new readers');
select is(public.set_book_chat(:'post', false), false, 'twice is the same');
select is(public.feed_book(:'post') ->> 'group_open', 'false', 'the call says so');
reset role;
select is(tests.lines(:'g', 'call_chat_closed'), 1, 'one line tells the members (once)');
select is(tests.nudges(:'clara', :'g'), 2, 'closing tells the invited that the invitation lapsed');
select is(tests.nudges(:'greta', :'g'), 1, 'a member who is in has no invitation: no second nudge');

select tests.act_as(:'sofia');
select is(public.feed_book(:'post') ->> 'invited', 'false', 'the invitation lapses');
select is((select open_invitations from public.inbox_summary()), 0, 'and the dot');
select throws_ok(format($$ select public.join_buddy_group(%L) $$, :'post'), '23514', 'book_chat_closed', 'join_buddy_group refuses (book_chat_closed)');
reset role;
select tests.act_as(:'greta');
select lives_ok(format($$ select public.send_message(%L, 'Wir schreiben weiter.', gen_random_uuid()) $$, :'g'), 'members still write');
reset role;
select tests.act_as(:'mira');
select is(public.set_book_chat(:'post', true), true, 'she opens it again');
reset role;
select is(tests.lines(:'g', 'call_chat_opened'), 1, 'with its line');
select is(tests.nudges(:'clara', :'g'), 3, 'opening brings her invitation back: she hears it');
select is(tests.nudges(:'greta', :'g'), 1, 'Greta is in, so nothing');

select tests.act_as(:'sofia');
select is(public.feed_book(:'post') ->> 'invited', 'true', 'the invitations are back');
reset role;
select is(tests.events(:'sofia', 'group_invite', :'g') + tests.events(:'lena', 'group_invite', :'g'), 1, 'without a second push (Lena''s first only)');

-- ------------------------------------------------------------------ the cap (D4)

-- Mira and Greta are in; 28 more make 30.
select tests.fill(:'g', 28);
select is(tests.active(:'g'), 30, 'thirty are in');
select tests.act_as(:'clara'); select public.join_book_read(:'post'); reset role;
select tests.act_as(:'clara');
select throws_ok(format($$ select public.join_buddy_group(%L) $$, :'post'), '23514', 'group_full', 'the 31st is refused (group_full)');
select is(public.feed_book(:'post') ->> 'invited', 'true', 'the invitation stays above 30');
reset role;
select tests.act_as(:'greta'); select public.leave_group(:'g'); reset role;
select tests.act_as(:'clara');
select is(public.join_buddy_group(:'post'), :'g'::uuid, 'a place freed: she joins');
reset role;

-- ------------------------------------------------------------------ the author leaves and comes back

select tests.act_as(:'mira');
select public.leave_group(:'g');
select is(public.feed_book(:'post') ->> 'invited', 'true', 'the author who left is invited back (still the call''s author)');
reset role;
select is((select count(*)::int from public.chat_group_members where conversation_id = :'g' and role = 'admin' and left_at is null), 1,
  'the group has an admin again (the longest member)');
select tests.act_as(:'mira');
select is(public.join_buddy_group(:'post'), :'g'::uuid, 'she comes back with „Gruppenchat beitreten“');
reset role;
select is((select role from public.chat_group_members where conversation_id = :'g' and member_id = :'mira'), 'member', 'as a member');

-- ------------------------------------------------------------------ hidden by the Orga, then deleted

select tests.act_as(:'mira');
select public.create_post(gen_random_uuid(), 'book', 'all', null, null, null, '{"status":"buddy","title":"Emma"}') as post2 \gset
reset role;
select tests.act_as(:'dora'); select public.join_book_read(:'post2'); reset role;
select tests.act_as(:'olga'); select public.admin_hide_post(:'post2', 'Test'); reset role;
select tests.act_as(:'mira');
select throws_ok(format($$ select public.create_buddy_group(%L) $$, :'post2'), 'P0002', 'feed_post_unavailable', 'a call the Orga hid gets no group');
reset role;
select tests.act_as(:'olga'); select public.admin_unhide_post(:'post2'); reset role;
select tests.act_as(:'mira');
select public.create_buddy_group(:'post2') as g2 \gset
reset role;
select tests.act_as(:'olga'); select public.admin_hide_post(:'post2', 'Test'); reset role;
select tests.act_as(:'dora');
select throws_ok(format($$ select public.join_buddy_group(%L) $$, :'post2'), 'P0002', 'feed_post_unavailable', 'nobody joins while it is hidden');
select is(jsonb_array_length(public.inbox() -> 'invitations'), 0, 'and no invitation shows');
reset role;
select tests.act_as(:'olga'); select public.admin_unhide_post(:'post2'); reset role;
select tests.act_as(:'dora');
select is(jsonb_array_length(public.inbox() -> 'invitations'), 1, 'unhidden: the invitation is back');
select public.join_buddy_group(:'post2');
reset role;

select tests.act_as(:'mira');
select public.delete_post(:'post2');
reset role;
select is((select source_post_id from public.chat_groups where conversation_id = :'g2'), null, 'the post deleted: the link is null');
select is(tests.lines(:'g2', 'call_gone'), 1, 'and the line call_gone says so');
select is(tests.active(:'g2'), 2, 'the group stays, with its members');
select is((select count(*)::int from public.buddy_reads where conversation_id = :'g2' and source_post_id is null), 1,
  'and its buddy read goes on, the link to the call null');
select tests.act_as(:'mira');
select lives_ok(format($$ select public.send_message(%L, 'Wir bleiben hier.', gen_random_uuid()) $$, :'g2'), 'and stays writable');
reset role;
select tests.act_as(:'dora');
select is(jsonb_array_length(public.inbox() -> 'invitations'), 0, 'no invitation is left for a call that is gone');
reset role;

-- A banned author: the longest member becomes admin.
select tests.act_as(:'olga'); select public.ban_member(:'mira', 'Test'); reset role;
select is((select role from public.chat_group_members where conversation_id = :'g2' and member_id = :'dora'), 'admin', 'banned author: a stand-in admin');

select * from finish();
