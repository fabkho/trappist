-- The Feed, wave F2: push (docs/plans/feed.md):
--   supabase test db
--
-- Each new kind (comment, reply, reaction, pinned, friend's post): who gets an event, the defaults of the six switches
-- (on: comments, replies, poll ended, announcements; off: reactions, friends' posts), a switch turned off or on,
-- blocks, a post she may not read, the hourly cap on reactions, what the function is handed (post_id), and that the
-- recipient is asked again when it is sent.

begin;
select plan(31);

create schema if not exists tests;

insert into public.invite_codes (code, label, max_uses) values ('FEEDPUSH', 'feed push tests', 50);

create or replace function tests.member(p_name text)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          lower(p_name) || '-' || v_id || '@example.com',
          jsonb_build_object('terms_accepted', true, 'invite_code', 'FEEDPUSH', 'name', p_name),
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
returns void language plpgsql as $$
begin
  insert into public.connections (requester_id, addressee_id, status, responded_at)
  values (p_a, p_b, 'accepted', now());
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

-- A device of hers (as the push test does).
create or replace function tests.device(p_name text)
returns void language sql as $$
  select public.save_push_subscription('https://push.example.test/' || p_name || '-' || gen_random_uuid(),
                                       repeat('B', 87), repeat('a', 22), 'Testbrowser ' || p_name);
$$;

create or replace function tests.events(p_recipient uuid, p_kind text, p_post uuid)
returns integer language sql security definer as $$
  select count(*)::int from public.push_events where recipient = p_recipient and kind = p_kind and post_id = p_post;
$$;

grant usage on schema tests to authenticated;
grant execute on all functions in schema tests to authenticated;

-- Anna posts; Berit and Cora are her friends, Clara is nobody's; Dora is blocked by Anna; Olga organises.
-- Everybody has a device.
select tests.member('Anna')  as anna_id  \gset
select tests.member('Berit') as berit_id \gset
select tests.member('Clara') as clara_id \gset
select tests.member('Dora')  as dora_id  \gset
select tests.member('Olga')  as olga_id  \gset
select tests.member('Cora')  as cora_id  \gset
select tests.connect(:'anna_id', :'berit_id');
select tests.connect(:'anna_id', :'cora_id');
update public.accounts set role = 'admin' where id = :'olga_id';
select tests.act_as(:'anna_id');   select tests.device('anna');
select tests.act_as(:'berit_id');  select tests.device('berit');
select tests.act_as(:'clara_id');  select tests.device('clara');
select tests.act_as(:'dora_id');   select tests.device('dora');
select tests.act_as(:'olga_id');   select tests.device('olga');
select tests.act_as(:'cora_id');   select tests.device('cora');
reset role;
delete from vault.secrets where name in ('push_function_url', 'push_webhook_secret');

-- ------------------------------------------------------------------ defaults

select tests.act_as(:'anna_id');
select is((select row(feed_comments, feed_replies, feed_reactions, feed_poll_ended, feed_pinned, feed_friend_posts)::text
             from public.get_notification_prefs()),
  row(true, true, false, true, true, false)::text, 'on: comments, replies, poll ended, announcements; off: reactions, friends'' posts');
select is((select row(feed_reactions, feed_friend_posts, requests)::text
             from public.set_notification_prefs(p_feed_reactions => true, p_feed_friend_posts => true)),
  row(true, true, true)::text, 'a switch turns on; the others stay');
select is((select row(feed_reactions, feed_friend_posts)::text
             from public.set_notification_prefs(p_feed_reactions => false, p_feed_friend_posts => false)),
  row(false, false)::text, 'and off again');
select ok(not has_function_privilege('authenticated', 'public.push_enqueue(uuid, text, uuid, uuid, text, uuid, uuid)', 'execute'),
  'the queue is the database''s alone');

-- ------------------------------------------------------- a friend's new post

-- Berit has turned „Freunde posten“ on; Cora has not.
select tests.act_as(:'berit_id');
select public.set_notification_prefs(p_feed_friend_posts => true);
select tests.act_as(:'anna_id');
select public.create_post(gen_random_uuid(), 'text', 'friends', 'Nur für euch.') as p_friends \gset
select public.create_post(gen_random_uuid(), 'text', 'all', 'Wer liest im November mit?') as p_all \gset
reset role;
select is(tests.events(:'berit_id', 'feed_friend_post', :'p_friends'), 1, 'a friend who wants it hears of a friends-only post');
select is(tests.events(:'berit_id', 'feed_friend_post', :'p_all'), 1, 'and of an all post');
select is(tests.events(:'cora_id', 'feed_friend_post', :'p_all'), 0, 'off by default: the other friend hears of nothing');
select is(tests.events(:'clara_id', 'feed_friend_post', :'p_all'), 0, 'nor a member who is no friend');
select is(tests.events(:'anna_id', 'feed_friend_post', :'p_all'), 0, 'never the author');

-- ------------------------------------------------------------------ comments

select tests.act_as(:'clara_id');
select public.add_comment(:'p_all', null, 'Ich bin dabei!', gen_random_uuid()) as c_clara \gset
reset role;
select is(tests.events(:'anna_id', 'feed_comment', :'p_all'), 1, 'a comment: the post''s author hears of it');
select is((select actor from public.push_events where kind = 'feed_comment' and post_id = :'p_all' and recipient = :'anna_id'),
  :'clara_id'::uuid, 'from the one who wrote it');
select is((select comment_id from public.push_events where kind = 'feed_comment' and post_id = :'p_all'), :'c_clara'::uuid,
  'about that comment');
select is((select count(*)::int from public.push_events where post_id = :'p_all' and kind = 'feed_comment' and recipient <> :'anna_id'), 0,
  'nobody else');
select tests.act_as(:'anna_id');
select public.add_comment(:'p_all', null, 'Meine eigene Frage', gen_random_uuid());
reset role;
select is(tests.events(:'anna_id', 'feed_comment', :'p_all'), 1, 'her own comment on her own post tells her nothing');

select tests.act_as(:'anna_id');
select public.set_notification_prefs(p_feed_comments => false);
select tests.act_as(:'clara_id');
select public.add_comment(:'p_all', null, 'Noch eine Frage', gen_random_uuid());
reset role;
select is(tests.events(:'anna_id', 'feed_comment', :'p_all'), 1, 'with the switch off: no second event');
select tests.act_as(:'anna_id');
select public.set_notification_prefs(p_feed_comments => true);

select tests.act_as(:'dora_id');
select public.block_member(:'anna_id');
reset role;
select tests.act_as(:'berit_id');
select public.add_comment(:'p_friends', null, 'Von Berit', gen_random_uuid()) as c_berit \gset
reset role;
select is(tests.events(:'anna_id', 'feed_comment', :'p_friends'), 1, 'a comment on a friends-only post reaches its author too');

-- ------------------------------------------------------------------- replies

select tests.act_as(:'cora_id');
select public.add_comment(:'p_friends', :'c_berit', 'Antwort von Cora', gen_random_uuid()) as r_cora \gset
select tests.act_as(:'berit_id');
select public.add_comment(:'p_friends', :'c_berit', '@Cora Danke!', gen_random_uuid(), :'r_cora');
reset role;
select is(tests.events(:'berit_id', 'feed_reply', :'p_friends'), 1, 'a reply: the author of the comment hears of it');
select is(tests.events(:'cora_id', 'feed_reply', :'p_friends'), 1, 'and the author of the reply it answers');
select is(tests.events(:'anna_id', 'feed_reply', :'p_friends'), 0, 'the post''s author hears of comments, not of replies');
select tests.act_as(:'cora_id');
select public.add_comment(:'p_friends', :'c_berit', '@Berit Gerne', gen_random_uuid(), :'r_cora');
reset role;
select is(tests.events(:'cora_id', 'feed_reply', :'p_friends'), 1, 'a reply to her own reply tells her nothing');
select is(tests.events(:'berit_id', 'feed_reply', :'p_friends'), 2, 'the comment''s author hears of each reply, once');

-- ----------------------------------------------------------------- reactions

select tests.act_as(:'clara_id');
insert into public.feed_reactions (post_id, account_id, emoji) values (:'p_all', auth.uid(), '❤️');
reset role;
select is(tests.events(:'anna_id', 'feed_reaction', :'p_all'), 0, 'off by default: a reaction tells nobody');
select tests.act_as(:'anna_id');
select public.set_notification_prefs(p_feed_reactions => true);
select tests.act_as(:'berit_id');
insert into public.feed_reactions (post_id, account_id, emoji) values (:'p_all', auth.uid(), '🔥');
reset role;
select is(tests.events(:'anna_id', 'feed_reaction', :'p_all'), 1, 'switched on: she hears of it');
select tests.act_as(:'cora_id');
insert into public.feed_reactions (post_id, account_id, emoji) values (:'p_all', auth.uid(), '📚');
reset role;
select is(tests.events(:'anna_id', 'feed_reaction', :'p_all'), 1, 'one such push per post and hour');

-- -------------------------------------------------------------- announcements

select tests.act_as(:'olga_id');
select public.pin_post(:'p_all');
reset role;
select is(tests.events(:'clara_id', 'feed_pinned', :'p_all'), 1, 'a pin: the members who may read the post hear of it');
select is(tests.events(:'olga_id', 'feed_pinned', :'p_all'), 0, 'not the Orga who pinned it');
select is(tests.events(:'berit_id', 'feed_pinned', :'p_all'), 1, 'friends too');
select tests.act_as(:'clara_id');
select public.set_notification_prefs(p_feed_pinned => false);
select tests.act_as(:'olga_id');
select public.unpin_post(:'p_all');
select public.pin_post(:'p_all');
reset role;
select is(tests.events(:'clara_id', 'feed_pinned', :'p_all'), 1, 'with the switch off a new pin tells her nothing');

-- ------------------------------------------------------------------ the hand-over

select is((public.push_delivery((select id from public.push_events where kind = 'feed_comment' and post_id = :'p_all' limit 1)) ->> 'post_id')::uuid,
  :'p_all'::uuid, 'the function is handed the post');
select is((public.push_delivery((select id from public.push_events where kind = 'feed_comment' and post_id = :'p_all' limit 1)) ->> 'wanted'),
  'true', 'wanted while she may read it');
select tests.act_as(:'anna_id');
select public.block_member(:'clara_id');
reset role;
select is((public.push_delivery((select id from public.push_events where kind = 'feed_comment' and post_id = :'p_all'
                                    and actor = :'clara_id' order by created_at limit 1)) ->> 'wanted'),
  'false', 'asked again when it is sent: a block since then stops it');

select * from finish();
rollback;
