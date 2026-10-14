-- The Feed, wave F3 (part two): a GIF in a comment (docs/plans/feed.md):
--   supabase test db
--
-- add_comment takes a GIF from KLIPY (https on static*.klipy.com, with its size) alone or with words and refuses
-- anything else; a comment keeps one of the two when it is edited; the thread carries the GIF (not for a tombstone, not
-- a hidden comment of somebody else's); a report shows it to the Orga; the export lists its address.

begin;
select plan(23);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('FEEDG3', 'feed media tests', 50);

create or replace function tests.member(p_name text)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          lower(p_name) || '-' || v_id || '@example.com',
          jsonb_build_object('terms_accepted', true, 'invite_code', 'FEEDG3', 'name', p_name),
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

grant usage on schema tests to authenticated;
grant execute on all functions in schema tests to authenticated;

select tests.member('Anna')  as anna_id  \gset
select tests.member('Berit') as berit_id \gset
select tests.member('Clara') as clara_id \gset
select tests.member('Olga')  as olga_id  \gset
select tests.connect(:'anna_id', :'berit_id');
update public.accounts set role = 'admin' where id = :'olga_id';

select tests.act_as(:'anna_id');
select public.create_post(gen_random_uuid(), 'text', 'all', 'Wer liest mit?') as p \gset
reset role;

select tests.act_as(:'berit_id');
select public.add_comment(:'p', null, 'Freude!', gen_random_uuid(), null, 'https://static.klipy.com/ii/a/b.webp', 480, 288) as c_both \gset
select public.add_comment(:'p', null, null, gen_random_uuid(), null, 'https://static1.klipy.com/ii/a/c.webp', 200, 120) as c_gif \gset
select public.add_comment(:'p', null, 'Nur Text', gen_random_uuid()) as c_text \gset
select is((select x ->> 'media_url' from jsonb_array_elements(public.feed_comments(:'p')) x where x ->> 'id' = :'c_both'), 'https://static.klipy.com/ii/a/b.webp',
  'a comment may carry a GIF with its words');
select is((select x ->> 'body' from jsonb_array_elements(public.feed_comments(:'p')) x where x ->> 'id' = :'c_gif'), null, 'a GIF alone has no words');
select throws_ok(format($$ select public.add_comment(%L, null, null, gen_random_uuid()) $$, :'p'), '23514', 'feed_comment_empty',
  'neither words nor a GIF is refused');
select throws_ok(format($$ select public.add_comment(%L, null, 'x', gen_random_uuid(), null, 'https://example.com/a.gif', 10, 10) $$, :'p'),
  '23514', 'feed_comment_media_invalid', 'an address that is not KLIPY''s is refused');
select throws_ok(format($$ select public.add_comment(%L, null, 'x', gen_random_uuid(), null, 'http://static.klipy.com/a.gif', 10, 10) $$, :'p'),
  '23514', 'feed_comment_media_invalid', 'so is a plain http one');
select throws_ok(format($$ select public.add_comment(%L, null, 'x', gen_random_uuid(), null, 'https://static.klipy.com.evil.com/a.gif', 10, 10) $$, :'p'),
  '23514', 'feed_comment_media_invalid', 'and a host that only starts like it');
select throws_ok(format($$ select public.add_comment(%L, null, 'x', gen_random_uuid(), null, 'https://static.klipy.com/a.webp', null, 10) $$, :'p'),
  '23514', 'feed_comment_media_invalid', 'a GIF needs its size');
select throws_ok(format($$ select public.add_comment(%L, null, 'x', gen_random_uuid(), null, 'https://static.klipy.com/a.webp', 0, 10) $$, :'p'),
  '23514', 'feed_comment_media_invalid', 'a size above 0');
select throws_ok(format($$ select public.add_comment(%L, null, 'x', gen_random_uuid(), null, null, 10, 10) $$, :'p'),
  '23514', 'feed_comment_media_invalid', 'and a size without a GIF is nonsense');
reset role;
select client_id as cid_both from public.feed_comments where id = :'c_both' \gset
select tests.act_as(:'berit_id');
select is(public.add_comment(:'p', null, 'Nochmal', :'cid_both', null, 'https://static.klipy.com/ii/a/z.webp', 10, 10), :'c_both'::uuid,
  'a retried client id returns the first comment');
reset role;

select tests.act_as(:'anna_id');
select is((select x ->> 'media_url' from jsonb_array_elements(public.feed_comments(:'p')) x where x ->> 'id' = :'c_both'), 'https://static.klipy.com/ii/a/b.webp', 'the thread carries the GIF');
select is((select x ->> 'media_width' from jsonb_array_elements(public.feed_comments(:'p')) x where x ->> 'id' = :'c_both'), '480', 'and its size');
select is((select x ->> 'media_url' from jsonb_array_elements(public.feed_comments(:'p')) x where x ->> 'id' = :'c_text'), null, 'a comment of words has none');
reset role;

-- editing: the words of a GIF comment may go, those of a text comment may not
select tests.act_as(:'berit_id');
select isnt(public.edit_comment(:'c_both', null), null, 'the words of a comment with a GIF may be taken away');
select is((select x ->> 'media_url' is not null from jsonb_array_elements(public.feed_comments(:'p')) x where x ->> 'id' = :'c_both'), true, 'the GIF stays');
select throws_ok(format($$ select public.edit_comment(%L, '  ') $$, :'c_text'), '23514', 'feed_comment_empty', 'a text comment keeps its words');
reset role;

-- the Orga hides it: nobody but its author sees the GIF
select tests.act_as(:'olga_id');
select public.admin_hide_comment(:'c_gif', 'Test');
reset role;
select tests.act_as(:'anna_id');
select is((select x ->> 'media_url' from jsonb_array_elements(public.feed_comments(:'p')) x where x ->> 'id' = :'c_gif'), null,
  'a hidden comment''s GIF is for its author only');
reset role;
select tests.act_as(:'berit_id');
select is((select x ->> 'media_url' from jsonb_array_elements(public.feed_comments(:'p')) x where x ->> 'id' = :'c_gif'),
  'https://static1.klipy.com/ii/a/c.webp', 'hers still shows');
reset role;

-- a tombstone keeps no GIF
select tests.act_as(:'berit_id');
select public.add_comment(:'p', :'c_both', 'Antwort', gen_random_uuid()) as r \gset
select public.delete_comment(:'c_both');
reset role;
select is((select deleted_at is not null and media_url is null and media_width is null from public.feed_comments where id = :'c_both'), true,
  'a comment with replies becomes a tombstone without its GIF');

-- the report shows the GIF to the Orga; the export lists it
select tests.act_as(:'berit_id');
select public.add_comment(:'p', null, null, gen_random_uuid(), null, 'https://static1.klipy.com/ii/a/d.webp', 200, 120) as c_gif2 \gset
reset role;
select tests.act_as(:'anna_id');
select public.report_feed_item(null, :'c_gif2', 'spam');
reset role;
select tests.act_as(:'olga_id');
select is((public.admin_report((select id from public.reports where comment_id = :'c_gif2')) #>> '{comment,media_url}'),
  'https://static1.klipy.com/ii/a/d.webp', 'admin_report shows the GIF of a reported comment');
reset role;
select tests.act_as(:'berit_id');
select is((select count(*)::int from jsonb_array_elements(public.export_my_data() -> 'feed_comments') x where x ->> 'gif_url' is not null), 2,
  'the export lists the GIFs of her comments (the tombstone has no address)');
select throws_ok($$ insert into public.feed_comments (post_id, body, client_id, media_url, media_width, media_height) select id, 'x', gen_random_uuid(), 'https://example.com/a.gif', 1, 1 from public.feed_posts limit 1 $$,
  '42501', null, 'the table itself stays closed');
reset role;
select throws_ok($$ insert into public.feed_comments (post_id, body, client_id, media_url, media_width, media_height) select id, 'x', gen_random_uuid(), 'https://example.com/a.gif', 1, 1 from public.feed_posts limit 1 $$,
  '23514', null, 'and the database itself refuses an address that is not KLIPY''s');

select * from finish();
rollback;
