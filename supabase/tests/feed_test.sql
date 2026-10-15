-- The Feed, wave F1 (docs/plans/feed.md):
--   supabase test db
--
-- Who sees what (all | friends × friend / not / self × block either way × banned author and viewer × hidden
-- admin author × incomplete viewer × moderated × anon), the stream (keyset, filter, the pinned post left out), the
-- writes (create idempotent, rate limit, shapes; edit sets edited_at and is refused on others; delete), pin / hide /
-- delete for the Orga only (logged), reactions as the chat's (and the same six emoji), reports with the post's text,
-- the live event feed.new, the export.

begin;
select plan(97);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('FEEDF1', 'feed tests', 50);

create or replace function tests.member(p_name text)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          lower(p_name) || '-' || v_id || '@example.com',
          jsonb_build_object('terms_accepted', true, 'invite_code', 'FEEDF1', 'name', p_name),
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

-- How many of the given posts the caller reads.
create or replace function tests.sees(variadic p_ids uuid[])
returns integer language sql security invoker as $$
  select count(*)::int from public.feed_posts where id = any (p_ids);
$$;

create or replace function tests.events(p_member uuid, p_post uuid)
returns integer language sql as $$
  select count(*)::int from realtime.messages
   where topic = public.member_topic(p_member) and event = 'feed.new' and payload ->> 'post_id' = p_post::text;
$$;

grant usage on schema tests to authenticated;
grant execute on all functions in schema tests to authenticated;

-- Anna writes, Berit is her friend, Clara is nobody's, Dora is blocked by Anna, Emma is banned, Olga organises
-- (and is a friend of nobody), Hilde is an admin who hid her profile, Nora has no finished profile.
select tests.member('Anna')  as anna_id  \gset
select tests.member('Berit') as berit_id \gset
select tests.member('Clara') as clara_id \gset
select tests.member('Dora')  as dora_id  \gset
select tests.member('Emma')  as emma_id  \gset
select tests.member('Olga')  as olga_id  \gset
select tests.member('Hilde') as hilde_id \gset
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, email_confirmed_at, created_at, updated_at)
values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
        'nora-' || gen_random_uuid() || '@example.com',
        jsonb_build_object('terms_accepted', true, 'invite_code', 'FEEDF1', 'name', 'Nora'), now(), now(), now());
select id as nora_id from public.profiles where name = 'Nora' order by created_at desc limit 1 \gset
select tests.connect(:'anna_id', :'berit_id');
select tests.connect(:'berit_id', :'dora_id');
update public.accounts set role = 'admin' where id in (:'olga_id', :'hilde_id');
update public.accounts set hidden = true where id = :'hilde_id';

-- ----------------------------------------------------------------- the writes

select tests.act_as(:'anna_id');
select public.create_post(gen_random_uuid(), 'text', 'friends', '  Nur für euch.  ') as p_friends \gset
select public.create_post(gen_random_uuid(), 'text', 'all', 'Wer liest im November mit?') as p_all \gset
select is((select body from public.feed_posts where id = :'p_friends'), 'Nur für euch.', 'a post is trimmed');
select is(public.create_post((select client_id from public.feed_posts where id = :'p_all'), 'text', 'all', 'ein anderer Text'),
  :'p_all'::uuid, 'the same client id returns the first post, idempotent');
select is((select count(*)::int from public.feed_posts where author_id = :'anna_id'), 2, 'and writes no second one');

select throws_ok($$ select public.create_post(gen_random_uuid(), 'text', 'all', '   ') $$,
  '23514', 'feed_body_empty', 'an empty post is refused');
select throws_ok(format($$ select public.create_post(gen_random_uuid(), 'text', 'all', %L) $$, repeat('x', 2001)),
  '23514', 'feed_body_too_long', 'one over 2000 characters too');
select throws_ok($$ select public.create_post(gen_random_uuid(), 'text', 'alle', 'x') $$,
  '23514', 'feed_visibility_invalid', 'a visibility other than all | friends is refused');
select throws_ok($$ select public.create_post(gen_random_uuid(), 'story', 'all', 'x') $$,
  '23514', 'feed_kind_invalid', 'a kind that does not exist yet is refused');
select throws_ok($$ insert into public.feed_posts (author_id, visibility, body, client_id) values (auth.uid(), 'all', 'x', gen_random_uuid()) $$,
  '42501', null, 'a post cannot be written straight into the table');
select throws_ok($$ update public.feed_posts set body = 'hacked' $$, '42501', null, 'nor changed');
select throws_ok($$ delete from public.feed_posts $$, '42501', null, 'nor deleted');

-- 20 per 24 h
select public.create_post(gen_random_uuid(), 'text', 'all', 'Nummer ' || n) from generate_series(1, 18) n;
select throws_ok($$ select public.create_post(gen_random_uuid(), 'text', 'all', 'zu viel') $$,
  '23514', 'feed_rate_limited', 'the 21st post within a day is refused');
reset role;
delete from public.feed_posts where author_id = :'anna_id' and body like 'Nummer %';

-- ----------------------------------------------------------- who sees what

-- Anna: her friends-only and her all post; Berit (friend), Clara (nobody), Dora (blocked by Anna, friend of Berit).
select tests.act_as(:'anna_id');
select is(tests.sees(:'p_friends', :'p_all'), 2, 'the author reads both of hers');
select tests.act_as(:'berit_id');
select is(tests.sees(:'p_friends', :'p_all'), 2, 'a friend reads both');
select tests.act_as(:'clara_id');
select is(tests.sees(:'p_friends'), 0, 'a member who is no friend does not read a friends-only post');
select is(tests.sees(:'p_all'), 1, 'but reads an all post (every member of every Volume)');
select throws_ok(format($$ select public.feed_post(%L) $$, :'p_friends'), 'P0002', 'feed_post_unavailable',
  'the single read says the same as for a post that is gone');

select tests.act_as(:'anna_id');
select public.block_member(:'dora_id');
select tests.act_as(:'dora_id');
select is(tests.sees(:'p_friends', :'p_all'), 0, 'a block hides both of her posts from the blocked');
select tests.act_as(:'anna_id');
select tests.act_as(:'dora_id');
select public.create_post(gen_random_uuid(), 'text', 'all', 'Doras Beitrag') as p_dora \gset
-- One transaction has one now(): give the posts their own times, so „newest first“ is a fact and not a tie.
reset role;
update public.feed_posts set created_at = now() - interval '3 hours' where id = :'p_friends';
update public.feed_posts set created_at = now() - interval '2 hours' where id = :'p_all';
update public.feed_posts set created_at = now() - interval '1 hour' where id = :'p_dora';
select tests.act_as(:'anna_id');
select is(tests.sees(:'p_dora'), 0, 'and the blocked one''s post is gone for the blocker');
select tests.act_as(:'anna_id');
select public.unblock_member(:'dora_id');
select tests.act_as(:'dora_id');
select is(tests.sees(:'p_all'), 1, 'unblocking brings them back');
select is(tests.sees(:'p_friends'), 0, 'friends-only still needs the friendship');

-- a later friend sees an older friends-only post (read at reading time)
reset role;
select tests.connect(:'anna_id', :'clara_id');
select tests.act_as(:'clara_id');
select is(tests.sees(:'p_friends'), 1, 'a friend made later reads the older friends-only post');
reset role;
delete from public.connections where requester_id = :'anna_id' and addressee_id = :'clara_id';

-- banned, incomplete, anon
reset role;
update public.accounts set banned_at = now() where id = :'emma_id';
select tests.act_as(:'emma_id');
select is(tests.sees(:'p_all'), 0, 'a banned viewer reads nothing');
select tests.act_as(:'anna_id');
select is(tests.sees(:'p_all') , 1, 'sanity: Anna reads her own');
reset role;
update public.accounts set banned_at = null where id = :'emma_id';

select tests.act_as(:'nora_id');
select is(tests.sees(:'p_all'), 0, 'a member without a finished profile reads nothing');
select throws_ok($$ select public.create_post(gen_random_uuid(), 'text', 'all', 'x') $$, '42501', 'feed_not_allowed',
  'and cannot post');
reset role;

set local role anon;
select throws_ok($$ select count(*) from public.feed_posts $$, '42501', null, 'a visitor has no access to posts');
select throws_ok($$ select public.feed_page() $$, '42501', null, 'nor to the stream');
reset role;

-- a banned author vanishes, and comes back
update public.accounts set banned_at = now() where id = :'anna_id';
select tests.act_as(:'clara_id');
select is(tests.sees(:'p_all'), 0, 'a banned author''s posts disappear');
reset role;
update public.accounts set banned_at = null where id = :'anna_id';
select tests.act_as(:'clara_id');
select is(tests.sees(:'p_all'), 1, 'an unban brings them back');
reset role;

-- a hidden admin cannot post, still reads; her reaction is refused by the policy, not by a function
-- (audit 2026-10-14, issue 8) — 42501 is what the Feed's client turns into a German sentence
select tests.act_as(:'hilde_id');
select throws_ok($$ select public.create_post(gen_random_uuid(), 'text', 'all', 'x') $$, '23514', 'feed_author_hidden',
  'an admin who hid her profile cannot post');
select throws_ok(format($$ insert into public.feed_reactions (post_id, account_id, emoji) values (%L, auth.uid(), '🔥') $$, :'p_all'),
  '42501', null, 'and cannot react: the policy on feed_reactions refuses it');
select is((select count(*)::int from public.feed_reactions where post_id = :'p_all'), 0, 'nothing of hers is stored');
reset role;

-- ----------------------------------------------------------------- the stream

select tests.act_as(:'berit_id');
select is((select jsonb_array_length(public.feed_page('all', null, null, 50))), 3, 'Berit''s stream: Anna''s two and Dora''s');
select is((select (public.feed_page('all', null, null, 50) -> 0 ->> 'id')::uuid), :'p_dora'::uuid, 'newest first');
select is((select jsonb_array_length(public.feed_page('friends', null, null, 50))), 3,
  'friends: her friends Anna (2) and Dora (3 incl. herself, Dora is hers)');
select is((select jsonb_array_length(public.feed_page('all', null, null, 1))), 1, 'a page respects the limit');
select is((select (public.feed_page('all', (select created_at from public.feed_posts where id = :'p_all'), :'p_all'::uuid, 50) -> 0 ->> 'id')::uuid),
  :'p_friends'::uuid, 'the keyset continues after a row');
select throws_ok($$ select public.feed_page('freunde') $$, '23514', 'feed_filter_invalid', 'an unknown filter is refused');
select tests.act_as(:'clara_id');
select is((select jsonb_array_length(public.feed_page('friends', null, null, 50))), 0, 'no friends, nothing in the friends filter');
select is((select jsonb_array_length(public.feed_page('all', null, null, 50))), 2, 'but Anna''s all post and Dora''s in all');
reset role;

-- ------------------------------------------------------------ edit and delete

select tests.act_as(:'anna_id');
select is(public.edit_post(:'p_all', 'Wer liest im November mit? (Effi Briest)') is not null, true, 'the author edits');
select ok((select edited_at is not null from public.feed_posts where id = :'p_all'), 'and the post carries edited_at');
select is(public.edit_post(:'p_friends', 'Nur für euch.'), null, 'the same text changes nothing');
select ok((select edited_at is null from public.feed_posts where id = :'p_friends'), 'and no „bearbeitet“');
select tests.act_as(:'berit_id');
select throws_ok(format($$ select public.edit_post(%L, 'meins') $$, :'p_all'), 'P0002', 'feed_post_unavailable',
  'nobody edits another''s post');
select throws_ok(format($$ select public.delete_post(%L) $$, :'p_all'), 'P0002', 'feed_post_unavailable',
  'nor deletes it');
select tests.act_as(:'anna_id');
select throws_ok(format($$ select public.edit_post(%L, '  ') $$, :'p_all'), '23514', 'feed_body_empty', 'an edit cannot empty it');

-- ----------------------------------------------------------------- reactions

select tests.act_as(:'berit_id');
select lives_ok(format($$ insert into public.feed_reactions (post_id, account_id, emoji) values (%L, auth.uid(), '🔥') $$, :'p_all'),
  'a friend reacts');
select lives_ok(format($$ insert into public.feed_reactions (post_id, account_id, emoji) values (%L, auth.uid(), '📚')
  on conflict (post_id, account_id) do update set emoji = excluded.emoji $$, :'p_all'), 'another emoji replaces hers');
select is((select count(*)::int from public.feed_reactions where post_id = :'p_all'), 1, 'one per member');
select throws_ok(format($$ insert into public.feed_reactions (post_id, account_id, emoji) values (%L, auth.uid(), '👍') $$, :'p_all'),
  '23514', null, 'only the six');
select throws_ok(format($$ insert into public.feed_reactions (post_id, account_id, emoji) values (%L, %L, '❤️') $$, :'p_all', :'anna_id'),
  '42501', null, 'never in somebody else''s name');
select tests.act_as(:'clara_id');
select throws_ok(format($$ insert into public.feed_reactions (post_id, account_id, emoji) values (%L, auth.uid(), '❤️') $$, :'p_friends'),
  '42501', null, 'no reaction on a post she cannot read');
select lives_ok(format($$ insert into public.feed_reactions (post_id, account_id, emoji) values (%L, auth.uid(), '❤️') $$, :'p_all'),
  'but on an all post');
select is((public.feed_post(:'p_all') -> 'reactions'), '{"❤️": 1, "📚": 1}'::jsonb, 'the counts per emoji');
select is((public.feed_post(:'p_all') ->> 'my_reaction'), '❤️', 'and hers');
select is((select count(*)::int from public.post_reactions(:'p_all')), 2, 'who reacted: both');
-- a block hides the reaction of the blocked
select tests.act_as(:'anna_id');
select public.block_member(:'clara_id');
select is((public.feed_post(:'p_all') -> 'reactions'), '{"📚": 1}'::jsonb, 'a blocked member''s reaction is not counted for the blocker');
select public.unblock_member(:'clara_id');
select tests.act_as(:'clara_id');
select lives_ok(format($$ delete from public.feed_reactions where post_id = %L and account_id = auth.uid() $$, :'p_all'), 'she takes it back');
reset role;

select ok(public.reaction_emojis() = array(select unnest(array['❤️', '😂', '😮', '😢', '🔥', '📚'])), 'reaction_emojis() is the chat''s six');
select ok(
  (select pg_get_constraintdef(oid) from pg_constraint where conname = 'message_reactions_emoji_known')
    ~ '❤️.*😂.*😮.*😢.*🔥.*📚',
  'and the chat''s constraint holds the same set');

-- -------------------------------------------------------- the Orga: pin, hide, delete

select tests.act_as(:'anna_id');
select throws_ok(format($$ select public.pin_post(%L) $$, :'p_all'), '42501', 'admin_only', 'a member cannot pin');
select throws_ok(format($$ select public.admin_hide_post(%L) $$, :'p_all'), '42501', 'admin_only', 'nor hide');
select throws_ok(format($$ select public.admin_delete_post(%L) $$, :'p_all'), '42501', 'admin_only', 'nor delete another''s post');
select tests.act_as(:'olga_id');
select throws_ok(format($$ select public.pin_post(%L) $$, :'p_friends'), '23514', 'feed_pin_needs_all', 'only an all post is pinned');
select lives_ok(format($$ select public.pin_post(%L) $$, :'p_all'), 'the Orga pins an all post');
select lives_ok(format($$ select public.pin_post(%L) $$, :'p_dora'), 'and another replaces it');
select is((select count(*)::int from public.feed_posts where pinned_at is not null), 1, 'one pinned at a time');
select is((public.feed_pinned() ->> 'id')::uuid, :'p_dora'::uuid, 'feed_pinned is the new one');
select tests.act_as(:'berit_id');
select is((select count(*)::int from jsonb_array_elements(public.feed_page('all', null, null, 50)) e where (e ->> 'id')::uuid = :'p_dora'::uuid), 0,
  'the pinned post is not in the stream pages');
select tests.act_as(:'olga_id');
select lives_ok(format($$ select public.admin_hide_post(%L, 'Werbung') $$, :'p_dora'), 'the Orga hides a post');
select is((select count(*)::int from public.feed_posts where pinned_at is not null), 0, 'a hidden post loses its pin');
select tests.act_as(:'berit_id');
select is(tests.sees(:'p_dora'), 0, 'nobody else reads it any more');
select tests.act_as(:'dora_id');
select is((public.feed_post(:'p_dora') ->> 'hidden'), 'true', 'its author still reads it, marked hidden');
select throws_ok(format($$ select public.edit_post(%L, 'neu') $$, :'p_dora'), '23514', 'feed_post_hidden', 'but cannot edit it');
select lives_ok(format($$ select public.delete_post(%L) $$, :'p_dora'), 'and can delete it');
select tests.act_as(:'olga_id');
select lives_ok(format($$ select public.admin_delete_post(%L) $$, :'p_friends'), 'the Orga deletes any post');
select is((select array_agg(action order by id) from public.admin_log_entries(10) where action like 'post_%' and at >= now()),
  array['post_pinned', 'post_pinned', 'post_hidden', 'post_deleted'], 'every step is in the log');
reset role;

-- ------------------------------------------------------------------- reports

select tests.act_as(:'berit_id');
select public.create_post(gen_random_uuid(), 'text', 'friends', 'Etwas Unfreundliches') as p_bad \gset
select tests.act_as(:'anna_id');
select public.block_member(:'dora_id');
select public.unblock_member(:'dora_id');
select tests.act_as(:'clara_id');
select throws_ok(format($$ select public.report_feed_item(%L, null, 'spam') $$, :'p_bad'), '23514', 'report_post_unavailable',
  'a post she cannot read cannot be reported');
select tests.act_as(:'anna_id');
select throws_ok(format($$ select public.report_feed_item(%L, null, 'spam') $$, :'p_all'), '23514', 'report_self', 'nor her own');
select throws_ok(format($$ select public.report_feed_item(%L, null, 'langweilig') $$, :'p_bad'), '23514', 'report_reason_invalid', 'a reason is one of the keys');
select lives_ok(format($$ select public.report_feed_item(%L, null, 'unangemessen', 'Bitte ansehen') $$, :'p_bad'), 'Anna reports a post');
reset role;
select is((select excerpt from public.reports where post_id = :'p_bad'), 'Etwas Unfreundliches', 'the text goes along');
select is((select reported_id from public.reports where post_id = :'p_bad'), :'berit_id'::uuid, 'about its author');
select tests.act_as(:'berit_id');
select public.edit_post(:'p_bad', 'Jetzt ganz nett');
select tests.act_as(:'olga_id');
select is((public.admin_report((select id from public.reports where post_id = :'p_bad')) #>> '{post,excerpt}'), 'Etwas Unfreundliches',
  'the Orga reads the text as it was reported, even a friends-only post');
select is((public.admin_report((select id from public.reports where post_id = :'p_bad')) #>> '{post,body}'), 'Jetzt ganz nett', 'and as it is now');
select is((select from_post from public.admin_reports() where reporter_id = :'anna_id'), true, 'the queue says it is about a post');
select lives_ok(format($$ select public.admin_delete_post(%L) $$, :'p_bad'), 'she deletes it');
select is((public.admin_report((select id from public.reports where post_id is null and excerpt is not null)) #>> '{post,deleted}'), 'true',
  'the report keeps its excerpt');
reset role;

-- ------------------------------------------------------------------- live

select tests.act_as(:'anna_id');
select public.create_post(gen_random_uuid(), 'text', 'friends', 'live, nur Freunde') as p_live_f \gset
select public.create_post(gen_random_uuid(), 'text', 'all', 'live, alle') as p_live_a \gset
reset role;
select is(tests.events(:'berit_id', :'p_live_f'), 1, 'feed.new reaches a friend for a friends-only post');
select is(tests.events(:'clara_id', :'p_live_f'), 0, 'not a member who is no friend');
select is(tests.events(:'clara_id', :'p_live_a'), 1, 'but for an all post');
select is(tests.events(:'anna_id', :'p_live_a'), 0, 'never the author');
select is(tests.events(:'nora_id', :'p_live_a'), 0, 'nor an unfinished profile');

-- ------------------------------------------------------------------ the export

reset role;
update public.books set isbn = '9783518465080', blurb = 'Ein Klappentext.' where profile_id = :'anna_id' and kind = 'top';
select tests.act_as(:'anna_id');
select is(jsonb_array_length(public.export_my_data() -> 'feed_posts'), 3, 'the export lists her posts');
select is((public.export_my_data() -> 'books' -> 0 ->> 'isbn') || '|' || (public.export_my_data() -> 'books' -> 0 ->> 'blurb'),
  '9783518465080|Ein Klappentext.', 'and still her books'' isbn and blurb (the export is built on its latest definition)');
select tests.act_as(:'berit_id');
select public.create_post(gen_random_uuid(), 'text', 'all', 'x');
insert into public.feed_reactions (post_id, account_id, emoji) values (:'p_live_a', auth.uid(), '😮');
select is((public.export_my_data() -> 'feed_reactions' -> 0 ->> 'post_author_name'), 'Anna', 'and her reactions with the post''s author');

select * from finish();
rollback;
