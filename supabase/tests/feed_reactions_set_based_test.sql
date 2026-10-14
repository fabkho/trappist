-- Feed reactions and comments decided set-based (20270401120000_feed_reactions_set_based.sql):
--   supabase test db
--
-- The answers stay what the per-row policy gave: a reaction of a member she may not see (blocked either way, banned,
-- hidden admin, profile not finished) is not there, her own always is, a post she may not read yields no reactions and
-- no counts, the helpers are internal. Plus a post with 60 reactions, where the one check per post must not change a
-- count. Timings are in the PR text (EXPLAIN ANALYZE before / after on ~100 members), not asserted here.

begin;
select plan(33);

create schema if not exists tests;

insert into public.invite_codes (code, label, max_uses) values ('FEEDRX', 'reaction tests', 200);

create or replace function tests.member(p_name text)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          lower(p_name) || '-' || v_id || '@example.com',
          jsonb_build_object('terms_accepted', true, 'invite_code', 'FEEDRX', 'name', p_name),
          now(), now(), now());
  update public.profiles
     set birth_date = '1985-06-15', city = 'Leipzig', lat = 51.3397, lng = 12.3731, genres = array['lyrik']
   where id = v_id;
  insert into public.books (profile_id, kind, position, title) values (v_id, 'top', 1, 'Emma');
  update public.profiles set completed_at = now() where id = v_id;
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

grant usage on schema tests to authenticated;
grant execute on all functions in schema tests to authenticated;

-- Anna writes. Berit is her friend, Clara nobody's. Dora is blocked by Anna, Fiona blocked Clara, Emma is banned,
-- Hilde is an admin who hid her profile, Nora has not finished her profile (she reacted before she lost it).
select tests.member('Anna')  as anna_id  \gset
select tests.member('Berit') as berit_id \gset
select tests.member('Clara') as clara_id \gset
select tests.member('Dora')  as dora_id  \gset
select tests.member('Emma')  as emma_id  \gset
select tests.member('Fiona') as fiona_id \gset
select tests.member('Hilde') as hilde_id \gset
select tests.member('Nora')  as nora_id  \gset
insert into public.connections (requester_id, addressee_id, status, responded_at)
values (:'anna_id', :'berit_id', 'accepted', now());
update public.accounts set role = 'admin' where id = :'hilde_id';
update public.accounts set hidden = true where id = :'hilde_id';

select tests.act_as(:'anna_id');
select public.create_post(gen_random_uuid(), 'text', 'all', 'Für alle.') as p_all \gset
select public.create_post(gen_random_uuid(), 'text', 'friends', 'Nur für euch.') as p_friends \gset
reset role;

-- The reactions, as rows (the table is nobody's to write straight; the owner may).
insert into public.feed_reactions (post_id, account_id, emoji) values
  (:'p_all', :'anna_id', '❤️'), (:'p_all', :'berit_id', '❤️'), (:'p_all', :'clara_id', '📚'),
  (:'p_all', :'dora_id', '🔥'), (:'p_all', :'emma_id', '🔥'), (:'p_all', :'fiona_id', '😂'),
  (:'p_all', :'hilde_id', '😮'), (:'p_all', :'nora_id', '😢'),
  (:'p_friends', :'anna_id', '❤️'), (:'p_friends', :'berit_id', '📚');
update public.profiles set completed_at = null where id = :'nora_id';
update public.accounts set banned_at = now() where id = :'emma_id';
insert into public.blocks (blocker_id, blocked_id) values (:'anna_id', :'dora_id'), (:'fiona_id', :'clara_id');

-- ----------------------------------------------------------------- internal

select ok(not has_function_privilege('authenticated', 'public.feed_reactions_readable(uuid)', 'execute'),
  'the raw reader of reactions is internal');
select ok(not has_function_privilege('anon', 'public.feed_reaction_summary(uuid)', 'execute'),
  'a visitor reads no counts');
select ok(not has_function_privilege('anon', 'public.post_reactions(uuid)', 'execute'),
  'nor the faces');

-- ------------------------------------------------------------ Anna, the author
-- Counted for her: herself, Berit, Clara, Fiona, Hilde (a hidden admin: not for others). Not: Dora (she blocked her),
-- Emma (banned), Nora (profile not finished).

select tests.act_as(:'anna_id');
select is(public.feed_post(:'p_all') -> 'reactions', '{"❤️": 2, "📚": 1, "😂": 1}'::jsonb,
  'the counts leave out the blocked, the banned, the hidden admin and the unfinished');
select is(public.feed_post(:'p_all') ->> 'my_reaction', '❤️', 'and her own emoji');
select is((select array_agg(account_id order by account_id) from public.post_reactions(:'p_all')),
  (select array_agg(x order by x) from unnest(array[:'anna_id', :'berit_id', :'clara_id', :'fiona_id']::uuid[]) x),
  'the faces are the same members');
select is((select count(*)::int from public.feed_reactions where post_id = :'p_all'), 4,
  'and the policy of the table, which stays, says the same');
select is(public.feed_post(:'p_friends') -> 'reactions', '{"❤️": 1, "📚": 1}'::jsonb, 'a friends-only post of hers counts its friends');

-- ---------------------------------------------------------------- Clara, a member who is no friend
-- Fiona blocked her: Fiona's reaction is not there for her; the friends-only post is not hers to read at all.

select tests.act_as(:'clara_id');
select is(public.feed_post(:'p_all') -> 'reactions', '{"❤️": 2, "📚": 1, "🔥": 1}'::jsonb,
  'Clara does not count Fiona (blocked her), counts Dora (not blocked for her), not Emma, Hilde, Nora');
select is(public.feed_post(:'p_all') ->> 'my_reaction', '📚', 'her own emoji');
select is((select count(*)::int from public.post_reactions(:'p_all')), 4, 'four faces for her');
select throws_ok(format($$ select public.feed_post(%L) $$, :'p_friends'), 'P0002', 'feed_post_unavailable',
  'a post she cannot read is unavailable');
select is((select count(*)::int from public.post_reactions(:'p_friends')), 0, 'it has no faces for her');
select is(public.feed_reaction_summary(:'p_friends'), '{"my": null, "counts": {}}'::jsonb,
  'and no counts, not even her own');
select is(public.feed_reaction_summary(gen_random_uuid()), '{"my": null, "counts": {}}'::jsonb,
  'a post that does not exist the same');

-- ---------------------------------------------------------------- Dora, blocked by Anna

select tests.act_as(:'dora_id');
select throws_ok(format($$ select public.feed_post(%L) $$, :'p_all'), 'P0002', 'feed_post_unavailable',
  'the blocked one reads no post of the blocker');
select is((select count(*)::int from public.post_reactions(:'p_all')), 0, 'and no faces under it');

-- --------------------------------------------------- Hilde, an admin who hid her profile

select tests.act_as(:'hilde_id');
select is(public.feed_post(:'p_all') ->> 'my_reaction', '😮', 'a hidden admin still reads her own reaction');
select is((public.feed_post(:'p_all') -> 'reactions' ->> '😮')::int, 1, 'and is counted for herself');
select is((select count(*)::int from public.post_reactions(:'p_all') where account_id = :'hilde_id'), 1, 'and shown to herself');

-- --------------------------------------------------- Nora, whose profile is not finished

select tests.act_as(:'nora_id');
select throws_ok(format($$ select public.feed_post(%L) $$, :'p_all'), 'P0002', 'feed_post_unavailable',
  'a member without a finished profile reads nothing of the Feed');

-- ------------------------------------------------------- Berit, a friend of Anna

select tests.act_as(:'berit_id');
select is(public.feed_post(:'p_friends') -> 'reactions', '{"❤️": 1, "📚": 1}'::jsonb, 'a friend reads the friends-only post and its counts');
select is((select count(*)::int from public.post_reactions(:'p_friends')), 2, 'and its faces');

-- ----------------------------------------------------------- 60 reactions on one post

reset role;
create temp table crowd (id uuid primary key);
insert into crowd select tests.member('Gast' || n) from generate_series(1, 60) n;
grant select on crowd to authenticated;
insert into public.feed_reactions (post_id, account_id, emoji)
select :'p_all', id, (public.reaction_emojis())[1 + (row_number() over ())::int % 6] from crowd;
-- ten of them with a block towards Clara, five banned, three with a profile not finished
insert into public.blocks (blocker_id, blocked_id) select id, :'clara_id' from (select id from crowd limit 10) x;
update public.accounts set banned_at = now() where id in (select id from crowd offset 10 limit 5);
update public.profiles set completed_at = null where id in (select id from crowd offset 15 limit 3);

select tests.act_as(:'berit_id');
select is((select count(*)::int from public.post_reactions(:'p_all')), 5 + 60 - 5 - 3, 'Berit: the crowd minus the banned and the unfinished');
select is((select sum(value::int)::int from jsonb_each_text(public.feed_post(:'p_all') -> 'reactions')), 5 + 60 - 5 - 3,
  'and the counts add up to the faces');
select tests.act_as(:'clara_id');
select is((select count(*)::int from public.post_reactions(:'p_all')), 4 + 60 - 10 - 5 - 3,
  'Clara: and without the ten who blocked her');
select is((select sum(value::int)::int from jsonb_each_text(public.feed_post(:'p_all') -> 'reactions')), 4 + 60 - 10 - 5 - 3,
  'counts and faces agree');
select is((select count(*)::int from public.feed_reactions where post_id = :'p_all'), 4 + 60 - 10 - 5 - 3,
  'and the policy of the table, which stays, agrees');

-- ----------------------------------------------------------------- the comments
-- The same rule for who reads which comment: blocked, banned, hidden admin and unfinished authors are not there, a
-- tombstone is, a reply under a comment she does not read is not.

reset role;
insert into public.feed_comments (id, post_id, author_id, body, client_id) values
  ('00000000-0000-0000-0000-00000000c001', :'p_all', :'berit_id', 'von Berit', gen_random_uuid()),
  ('00000000-0000-0000-0000-00000000c002', :'p_all', :'fiona_id', 'von Fiona', gen_random_uuid()),
  ('00000000-0000-0000-0000-00000000c003', :'p_all', :'emma_id', 'von Emma', gen_random_uuid()),
  ('00000000-0000-0000-0000-00000000c004', :'p_all', :'hilde_id', 'von Hilde', gen_random_uuid());
insert into public.feed_comments (post_id, author_id, parent_id, body, client_id) values
  (:'p_all', :'berit_id', '00000000-0000-0000-0000-00000000c002', 'Antwort an Fiona', gen_random_uuid()),
  (:'p_all', :'berit_id', '00000000-0000-0000-0000-00000000c001', 'Antwort an Berit', gen_random_uuid());
insert into public.feed_comments (id, post_id, author_id, body, deleted_at, client_id) values
  ('00000000-0000-0000-0000-00000000c005', :'p_all', null, null, now(), gen_random_uuid());

select tests.act_as(:'clara_id');
-- Clara reads Berit, the tombstone and the reply to Berit; not Fiona (blocked her), Emma (banned), Hilde (hidden
-- admin), nor the reply under Fiona (no parent she reads).
select is(public.feed_comment_count(:'p_all'), 2, 'Clara counts Berit and the reply to Berit (a tombstone is not counted)');
select is(jsonb_array_length(public.feed_comments(:'p_all')), 2, 'the thread: Berit and the tombstone');
select is(jsonb_array_length(public.feed_comments(:'p_all') -> 0 -> 'replies'), 1, 'with the one reply under Berit');

-- Hilde: a hidden admin reads the others as any member and her own comment; Emma (banned) is gone.
select tests.act_as(:'hilde_id');
select is(public.feed_comment_count(:'p_all'), 5, 'Hilde counts Berit, Fiona, herself and the two replies');
select is(jsonb_array_length(public.feed_comments(:'p_all')), 4, 'the thread: those three and the tombstone');

select * from finish();
rollback;
