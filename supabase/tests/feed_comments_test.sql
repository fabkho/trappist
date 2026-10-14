-- The Feed, wave F2: comments (docs/plans/feed.md):
--   supabase test db
--
-- Comments are written and read only through the functions (no table grant); one reply level; they follow the post's
-- visibility and the author's (blocks, bans); edit sets edited_at; delete is a delete or, with replies, a tombstone;
-- the post's author deletes any comment under hers; the Orga hides and deletes (logged); a comment is reported with
-- its text; a deleted account leaves a tombstone or nothing; the live event feed.comment; the export.

begin;
select plan(84);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('FEEDF2', 'feed comment tests', 50);

create or replace function tests.member(p_name text)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          lower(p_name) || '-' || v_id || '@example.com',
          jsonb_build_object('terms_accepted', true, 'invite_code', 'FEEDF2', 'name', p_name),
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

-- The comments the caller reads under a post, replies included.
create or replace function tests.thread(p_post uuid)
returns integer language sql as $$
  select (count(*) + coalesce(sum(jsonb_array_length(e -> 'replies')), 0))::int
    from jsonb_array_elements(public.feed_comments(p_post)) e;
$$;

-- Straight from the table, which the members cannot read.
create or replace function tests.client_of(p_id uuid)
returns uuid language sql security definer as $$ select client_id from public.feed_comments where id = p_id; $$;

create or replace function tests.reply_to_of(p_id uuid)
returns uuid language sql security definer as $$ select reply_to_id from public.feed_comments where id = p_id; $$;

create or replace function tests.events(p_member uuid, p_post uuid)
returns integer language sql as $$
  select count(*)::int from realtime.messages
   where topic = public.member_topic(p_member) and event = 'feed.comment' and payload ->> 'post_id' = p_post::text;
$$;

grant usage on schema tests to authenticated;
grant execute on all functions in schema tests to authenticated;

-- Anna writes; Berit is her friend; Clara is nobody's; Dora is blocked by Berit; Emma will be banned; Olga organises;
-- Hilde is an admin who hid her profile.
select tests.member('Anna')  as anna_id  \gset
select tests.member('Berit') as berit_id \gset
select tests.member('Clara') as clara_id \gset
select tests.member('Dora')  as dora_id  \gset
select tests.member('Emma')  as emma_id  \gset
select tests.member('Olga')  as olga_id  \gset
select tests.member('Hilde') as hilde_id \gset
select tests.connect(:'anna_id', :'berit_id');
update public.accounts set role = 'admin' where id in (:'olga_id', :'hilde_id');
update public.accounts set hidden = true where id = :'hilde_id';

select tests.act_as(:'anna_id');
select public.create_post(gen_random_uuid(), 'text', 'all', 'Wer liest im November mit?') as p_all \gset
select public.create_post(gen_random_uuid(), 'text', 'friends', 'Nur für euch.') as p_friends \gset
reset role;

-- ---------------------------------------------------------------- the table

select tests.act_as(:'berit_id');
select throws_ok($$ select * from public.feed_comments $$, '42501', null, 'the table is nobody''s to read');
select throws_ok(format($$ insert into public.feed_comments (post_id, author_id, body, client_id)
                          values (%L, auth.uid(), 'x', gen_random_uuid()) $$, :'p_all'),
  '42501', null, 'nor to write');
select ok(not has_function_privilege('anon', 'public.add_comment(uuid, uuid, text, uuid, uuid, text, integer, integer)', 'execute'),
  'a visitor comments on nothing');
select ok(not has_function_privilege('authenticated', 'public.feed_comments_readable(uuid)', 'execute'),
  'the raw reader is internal');

-- --------------------------------------------------------------- the writes

select public.add_comment(:'p_all', null, '  Ich bin dabei!  ', gen_random_uuid()) as c_berit \gset
select is((select e ->> 'body' from jsonb_array_elements(public.feed_comments(:'p_all')) e), 'Ich bin dabei!',
  'a comment is trimmed');
select tests.act_as(:'berit_id');
select is(public.add_comment(:'p_all', null, 'ein anderer Text',
    tests.client_of(:'c_berit')),
  :'c_berit'::uuid, 'the same client id returns the first comment');
select throws_ok($$ select public.add_comment(gen_random_uuid(), null, 'x', gen_random_uuid()) $$,
  'P0002', 'feed_post_unavailable', 'a post that is not there');
select throws_ok(format($$ select public.add_comment(%L, null, '   ', gen_random_uuid()) $$, :'p_all'),
  '23514', 'feed_comment_empty', 'an empty comment is refused');
select throws_ok(format($$ select public.add_comment(%L, null, %L, gen_random_uuid()) $$, :'p_all', repeat('x', 1001)),
  '23514', 'feed_comment_too_long', 'one over 1000 characters too');
select throws_ok(format($$ select public.add_comment(%L, null, 'x', null) $$, :'p_all'),
  '23514', 'feed_client_id_missing', 'a client id is required');

select tests.act_as(:'clara_id');
select throws_ok(format($$ select public.add_comment(%L, null, 'Darf ich?', gen_random_uuid()) $$, :'p_friends'),
  'P0002', 'feed_post_unavailable', 'a friends-only post takes no comment from a member who cannot read it');
select throws_ok(format($$ select public.feed_comments(%L) $$, :'p_friends'),
  'P0002', 'feed_post_unavailable', 'and shows her none');
select throws_ok(format($$ select public.add_comment(%L, %L, 'x', gen_random_uuid()) $$, :'p_friends', :'c_berit'),
  'P0002', 'feed_post_unavailable', 'a parent of another post is not a way in');

select tests.act_as(:'hilde_id');
select throws_ok(format($$ select public.add_comment(%L, null, 'Hallo', gen_random_uuid()) $$, :'p_all'),
  '23514', 'feed_author_hidden', 'an admin with a hidden profile comments on nothing');

-- 100 per 24 h
select tests.act_as(:'dora_id');
select public.add_comment(:'p_all', null, 'Nummer ' || n, gen_random_uuid()) from generate_series(1, 100) n;
select throws_ok(format($$ select public.add_comment(%L, null, 'zu viel', gen_random_uuid()) $$, :'p_all'),
  '23514', 'feed_comment_rate_limited', 'the 101st comment within a day is refused');
reset role;
delete from public.feed_comments where author_id = :'dora_id';

-- ---------------------------------------------------------------- one level

select tests.act_as(:'clara_id');
select public.add_comment(:'p_all', :'c_berit', 'Ich auch!', gen_random_uuid()) as r_clara \gset
select tests.act_as(:'anna_id');
select throws_ok(format($$ select public.add_comment(%L, %L, 'Antwort auf eine Antwort', gen_random_uuid()) $$, :'p_all', :'r_clara'),
  '23514', 'feed_comment_parent_invalid', 'a reply cannot be the parent of one');
select public.add_comment(:'p_all', :'c_berit', '@Clara Wie schön!', gen_random_uuid(), :'r_clara') as r_anna \gset
select is(tests.reply_to_of(:'r_anna'), :'r_clara'::uuid,
  'a reply to a reply hangs under the top-level comment and names the one it answers');
select throws_ok(format($$ select public.add_comment(%L, null, 'x', gen_random_uuid(), %L) $$, :'p_all', :'r_clara'),
  '23514', 'feed_comment_parent_invalid', 'a reply to nobody names nobody');
reset role;
select throws_ok(format($$ insert into public.feed_comments (post_id, author_id, parent_id, body, client_id)
                           values (%L, %L, %L, 'x', gen_random_uuid()) $$, :'p_all', :'anna_id', :'r_clara'),
  '23514', 'feed_comment_parent_invalid', 'the trigger holds the same line');

-- One transaction has one now(): give the three their own moments.
update public.feed_comments set created_at = now() - interval '1 hour' where id = :'c_berit';
update public.feed_comments set created_at = now() - interval '2 minutes' where id = :'r_clara';
update public.feed_comments set created_at = now() - interval '1 minute' where id = :'r_anna';
select tests.act_as(:'berit_id');
select is(tests.thread(:'p_all'), 3, 'the thread: one comment and two replies');
select is((select jsonb_array_length(e -> 'replies') from jsonb_array_elements(public.feed_comments(:'p_all')) e), 2,
  'the replies hang under their comment');
select is((select e -> 'replies' -> 0 ->> 'body' from jsonb_array_elements(public.feed_comments(:'p_all')) e), 'Ich auch!',
  'oldest first');
select is((public.feed_post(:'p_all') ->> 'comment_count')::int, 3, 'the post says how many');
select is((select e ->> 'mine' from jsonb_array_elements(public.feed_comments(:'p_all')) e), 'true', 'her own is marked');

-- ------------------------------------------------------------- who sees what

-- Dora comments; Berit blocks her: the two no longer see each other's comments, Clara sees both.
select tests.act_as(:'dora_id');
select public.add_comment(:'p_all', null, 'Von Dora', gen_random_uuid()) as c_dora \gset
select public.add_comment(:'p_all', :'c_berit', 'Dora antwortet Berit', gen_random_uuid()) as r_dora \gset
select tests.act_as(:'berit_id');
select public.block_member(:'dora_id');
select is(tests.thread(:'p_all'), 3, 'a blocked member''s comments and replies are not there for the one who blocked her');
select is((public.feed_post(:'p_all') ->> 'comment_count')::int, 3, 'nor in the count');
select tests.act_as(:'dora_id');
select is(tests.thread(:'p_all'), 1, 'nor the blocker''s for her: only her own top-level comment is left, her reply sat under Berit''s');
select tests.act_as(:'clara_id');
select is(tests.thread(:'p_all'), 5, 'a third member sees every one');
select tests.act_as(:'berit_id');
select public.unblock_member(:'dora_id');
select is(tests.thread(:'p_all'), 5, 'unblocking brings them back');

-- Banned: gone, back when unbanned.
reset role;
select tests.act_as(:'emma_id');
select public.add_comment(:'p_all', null, 'Von Emma', gen_random_uuid()) as c_emma \gset
reset role;
update public.accounts set banned_at = now() where id = :'emma_id';
select tests.act_as(:'clara_id');
select is(tests.thread(:'p_all'), 5, 'a banned member''s comment is not there');
reset role;
update public.accounts set banned_at = null where id = :'emma_id';
select tests.act_as(:'clara_id');
select is(tests.thread(:'p_all'), 6, 'and is back when she is not');

-- ---------------------------------------------------------------------- edit

select tests.act_as(:'berit_id');
select isnt(public.edit_comment(:'c_berit', 'Ich bin sehr gern dabei!'), null, 'she edits her comment');
select is((select e ->> 'edited_at' is not null from jsonb_array_elements(public.feed_comments(:'p_all')) e
            where e ->> 'id' = :'c_berit'), true, 'and it says so (bearbeitet)');
select is(public.edit_comment(:'c_berit', 'Ich bin sehr gern dabei!'), null, 'the same text again changes nothing');
select throws_ok(format($$ select public.edit_comment(%L, '') $$, :'c_berit'), '23514', 'feed_comment_empty', 'an empty text is refused');
select tests.act_as(:'clara_id');
select throws_ok(format($$ select public.edit_comment(%L, 'gehackt') $$, :'c_berit'), 'P0002', 'feed_comment_unavailable',
  'nobody edits another''s comment');
select tests.act_as(:'anna_id');
select throws_ok(format($$ select public.edit_comment(%L, 'gehackt') $$, :'c_berit'), 'P0002', 'feed_comment_unavailable',
  'not even the post''s author');

-- -------------------------------------------------------------------- delete

-- A comment with replies becomes a tombstone; without, it goes. The author of the post deletes any under hers.
select tests.act_as(:'berit_id');
select lives_ok(format($$ select public.delete_comment(%L) $$, :'c_berit'), 'Berit deletes her comment, which has replies');
select is((select e ->> 'deleted' from jsonb_array_elements(public.feed_comments(:'p_all')) e where e ->> 'id' = :'c_berit'), 'true',
  'it stays as a tombstone');
select is((select (e ->> 'body') || (e ->> 'author_id') is null from jsonb_array_elements(public.feed_comments(:'p_all')) e
            where e ->> 'id' = :'c_berit'), true, 'with no text and no author');
select is((select jsonb_array_length(e -> 'replies') from jsonb_array_elements(public.feed_comments(:'p_all')) e
            where e ->> 'id' = :'c_berit'), 3, 'the replies keep their place');
select is((public.feed_post(:'p_all') ->> 'comment_count')::int, 5, 'a tombstone is not counted');
select throws_ok(format($$ select public.delete_comment(%L) $$, :'c_berit'), 'P0002', 'feed_comment_unavailable',
  'and cannot be deleted again');
select tests.act_as(:'clara_id');
select throws_ok(format($$ select public.delete_comment(%L) $$, :'c_emma'), 'P0002', 'feed_comment_unavailable',
  'a member does not delete another''s comment');
select throws_ok(format($$ select public.add_comment(%L, %L, 'x', gen_random_uuid()) $$, :'p_all', :'c_berit'),
  '23514', 'feed_comment_parent_invalid', 'a tombstone takes no more replies');
select lives_ok(format($$ select public.delete_comment(%L) $$, :'r_clara'), 'Clara deletes her reply');
select tests.act_as(:'anna_id');
select lives_ok(format($$ select public.delete_comment(%L) $$, :'c_emma'), 'Anna deletes a comment under her post');
select lives_ok(format($$ select public.delete_comment(%L) $$, :'r_anna'), 'and her own reply');
reset role;
select is((select count(*)::int from public.feed_comments where id = :'c_berit'), 1, 'the tombstone stays while a reply is left');
select tests.act_as(:'dora_id');
select lives_ok(format($$ select public.delete_comment(%L) $$, :'r_dora'), 'the last reply of a tombstone goes');
reset role;
select is((select count(*)::int from public.feed_comments where id in (:'c_berit', :'r_anna', :'r_clara', :'r_dora')), 0,
  'and the tombstone with it');
select is((select count(*)::int from public.feed_comments where parent_id = :'c_berit'), 0, 'and no reply is left');

-- -------------------------------------------------------------------- the Orga

select tests.act_as(:'berit_id');
select public.add_comment(:'p_all', null, 'Eine Werbung', gen_random_uuid()) as c_ad \gset
select public.add_comment(:'p_all', null, 'Noch eine', gen_random_uuid()) as c_ad2 \gset
select tests.act_as(:'clara_id');
select throws_ok(format($$ select public.admin_hide_comment(%L) $$, :'c_ad'), '42501', 'admin_only', 'only the Orga hides');
select tests.act_as(:'olga_id');
select lives_ok(format($$ select public.admin_hide_comment(%L, 'Werbung') $$, :'c_ad'), 'the Orga hides a comment');
select tests.act_as(:'clara_id');
select is((select e ->> 'body' from jsonb_array_elements(public.feed_comments(:'p_all')) e where e ->> 'id' = :'c_ad'), null,
  'the others read no text');
select is((select e ->> 'hidden' from jsonb_array_elements(public.feed_comments(:'p_all')) e where e ->> 'id' = :'c_ad'), 'true',
  'only the line that it is hidden');
select tests.act_as(:'berit_id');
select is((select e ->> 'body' from jsonb_array_elements(public.feed_comments(:'p_all')) e where e ->> 'id' = :'c_ad'), 'Eine Werbung',
  'its author still reads hers, marked');
select throws_ok(format($$ select public.edit_comment(%L, 'anders') $$, :'c_ad'), '23514', 'feed_comment_hidden', 'but cannot edit it');
select tests.act_as(:'olga_id');
select lives_ok(format($$ select public.admin_unhide_comment(%L) $$, :'c_ad'), 'the Orga shows it again');
select lives_ok(format($$ select public.admin_delete_comment(%L) $$, :'c_ad2'), 'the Orga deletes a comment');
select is((select array_agg(action order by id) from public.admin_log_entries(10) where action like 'comment_%' and at >= now()),
  array['comment_hidden', 'comment_unhidden', 'comment_deleted'], 'every step is in the log');

-- --------------------------------------------------------------------- reports

select tests.act_as(:'clara_id');
select throws_ok(format($$ select public.report_feed_item(null, null, 'spam') $$), '23514', 'report_target_invalid',
  'a report names a post or a comment');
select throws_ok(format($$ select public.report_feed_item(%L, %L, 'spam') $$, :'p_all', :'c_ad'), '23514', 'report_target_invalid',
  'not both');
select lives_ok(format($$ select public.report_feed_item(null, %L, 'spam', 'Werbung') $$, :'c_ad'), 'Clara reports a comment');
reset role;
select is((select excerpt || '|' || reported_id::text || '|' || item_kind from public.reports where comment_id = :'c_ad'),
  'Eine Werbung|' || :'berit_id' || '|comment', 'the text goes along, about its author');
select tests.act_as(:'berit_id');
select throws_ok(format($$ select public.report_feed_item(null, %L, 'spam') $$, :'c_ad'), '23514', 'report_self', 'not her own');
select tests.act_as(:'clara_id');
select throws_ok(format($$ select public.report_feed_item(null, %L, 'spam') $$, :'c_emma'), '23514', 'report_comment_unavailable',
  'nor a comment that is gone');
select tests.act_as(:'berit_id');
select public.edit_comment(:'c_ad', 'Jetzt ganz nett');
select tests.act_as(:'olga_id');
select is((public.admin_report((select id from public.reports where comment_id = :'c_ad')) #>> '{comment,excerpt}'), 'Eine Werbung',
  'the Orga reads it as it was reported');
select is((public.admin_report((select id from public.reports where comment_id = :'c_ad')) #>> '{comment,body}'), 'Jetzt ganz nett',
  'and as it is now');
select is((select from_comment from public.admin_reports() where reported_id = :'berit_id'), true, 'the queue says it is about a comment');
select is((select from_post from public.admin_reports() where reported_id = :'berit_id'), false, 'and not about a post');
select lives_ok(format($$ select public.admin_delete_comment(%L) $$, :'c_ad'), 'she deletes it');
select is((public.admin_report((select id from public.reports where item_kind = 'comment' and comment_id is null and reported_id = :'berit_id')) #>> '{comment,deleted}'),
  'true', 'the report keeps its excerpt');

-- ---------------------------------------------------------------------- live

select tests.act_as(:'anna_id');
select public.create_post(gen_random_uuid(), 'text', 'all', 'live') as p_live \gset
select tests.act_as(:'clara_id');
select public.add_comment(:'p_live', null, 'Clara zuerst', gen_random_uuid()) as c_live \gset
reset role;
select is(tests.events(:'anna_id', :'p_live'), 1, 'feed.comment reaches the post''s author');
select is(tests.events(:'clara_id', :'p_live'), 0, 'never the one who commented');
select tests.act_as(:'berit_id');
select public.add_comment(:'p_live', null, 'Berit danach', gen_random_uuid());
select tests.act_as(:'dora_id');
select public.add_comment(:'p_live', null, 'Dora zuletzt', gen_random_uuid());
reset role;
select is(tests.events(:'clara_id', :'p_live'), 2, 'a member who commented hears of the next ones');
select is(tests.events(:'berit_id', :'p_live'), 1, 'but not of one across a block (Dora)');

-- ---------------------------------------------------------- deleting an account

select tests.act_as(:'clara_id');
select public.add_comment(:'p_all', null, 'Claras Kommentar', gen_random_uuid()) as c_cl2 \gset
select tests.act_as(:'berit_id');
select public.add_comment(:'p_all', null, 'Von Berit, mit Antwort', gen_random_uuid()) as c_b2 \gset
select public.add_comment(:'p_all', :'c_cl2', 'Berit antwortet', gen_random_uuid()) as r_b2 \gset
select tests.act_as(:'clara_id');
select public.add_comment(:'p_all', :'c_b2', 'Clara antwortet Berit', gen_random_uuid()) as r_c2 \gset
reset role;
delete from auth.users where id = :'berit_id';
select is((select deleted_at is not null and body is null and author_id is null from public.feed_comments where id = :'c_b2'), true,
  'her comment with replies stays as a tombstone with no author');
select is((select count(*)::int from public.feed_comments where id = :'r_b2'), 0, 'her reply goes');
select is((select count(*)::int from public.feed_comments where id = :'r_c2'), 1, 'the reply of another stays');

-- ----------------------------------------------------------------- the post goes

select tests.act_as(:'anna_id');
select lives_ok(format($$ select public.delete_post(%L) $$, :'p_all'), 'Anna deletes her post');
reset role;
select is((select count(*)::int from public.feed_comments where post_id = :'p_all'), 0, 'its comments go with it');

-- ----------------------------------------------------------------- the export

select tests.act_as(:'clara_id');
select public.create_post(gen_random_uuid(), 'text', 'all', 'Claras Beitrag') as p_clara \gset
select public.add_comment(:'p_clara', null, 'Mein eigener Kommentar', gen_random_uuid());
select is((select count(*)::int from jsonb_array_elements(public.export_my_data() -> 'feed_comments') e
            where e ->> 'body' = 'Mein eigener Kommentar'), 1, 'the export lists her comments with their text');
select is((public.export_my_data() -> 'notification_prefs' ->> 'feed_comments'), 'true', 'and the Feed''s notification switches');

select * from finish();
rollback;
