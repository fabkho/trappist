-- The Feed, wave F3: photo posts (docs/plans/feed.md):
--   supabase test db
--
-- The private bucket feed-media: a member writes only into her own folder (a complete, non-banned, non-hidden
-- one), reads her own objects and the objects of a post feed_post_visible() lets her read (all | friends × friend /
-- not × block × ban × hidden post), the Orga those of a post with an open report; anon nothing. create_post takes 1–4
-- photos for kind image, refuses what is not hers, not uploaded, of a wrong type, used before, and none on a text
-- post; a caption may be emptied on a photo post, never a text. A deleted post (hers, the Orga's, her account) queues
-- its files for the sweep, which now takes feed-media too; an upload no post points at is swept after a day. The
-- table has no grant; feed_post, feed_page, admin_report and the export carry the photos.

begin;
select plan(72);

create schema if not exists tests;

-- ------------------------------------------------------------------ fixtures

insert into public.invite_codes (code, label, max_uses) values ('FEEDF3', 'feed media tests', 50);

create or replace function tests.member(p_name text)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data,
                          email_confirmed_at, created_at, updated_at)
  values (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          lower(p_name) || '-' || v_id || '@example.com',
          jsonb_build_object('terms_accepted', true, 'invite_code', 'FEEDF3', 'name', p_name),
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

-- An object as the Storage API leaves it (the bytes do not matter here).
create or replace function tests.object(p_name text, p_mime text default 'image/jpeg')
returns void language sql as $$
  insert into storage.objects (bucket_id, name, metadata)
  values ('feed-media', p_name, jsonb_build_object('mimetype', p_mime, 'size', 1234));
$$;

-- How many of the given objects the caller reads.
create or replace function tests.readable(variadic p_names text[])
returns integer language sql security invoker as $$
  select count(*)::int from storage.objects where bucket_id = 'feed-media' and name = any (p_names);
$$;

create or replace function tests.path(p_owner uuid, p_ext text default 'jpg')
returns text language sql as $$
  select format('%s/%s.%s', p_owner, gen_random_uuid(), p_ext);
$$;

create or replace function tests.imgs(variadic p_paths text[])
returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('path', p, 'width', 1200, 'height', 800,
                                      'kind', case when p like '%.gif' then 'gif' else 'image' end))
    from unnest(p_paths) p;
$$;

grant usage on schema tests to authenticated, anon;
grant execute on all functions in schema tests to authenticated, anon;

-- Anna writes, Berit is her friend, Clara is nobody's, Dora is blocked by Anna, Emma is banned, Olga organises, Hilde
-- is an admin who hid her profile, Nora has no finished profile.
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
        jsonb_build_object('terms_accepted', true, 'invite_code', 'FEEDF3', 'name', 'Nora'), now(), now(), now());
select id as nora_id from public.profiles where name = 'Nora' order by created_at desc limit 1 \gset
select tests.connect(:'anna_id', :'berit_id');
update public.accounts set role = 'admin' where id in (:'olga_id', :'hilde_id');
update public.accounts set hidden = true where id = :'hilde_id';

-- ------------------------------------------------------------------- bucket

select is((select (public, file_size_limit, allowed_mime_types)::text from storage.buckets where id = 'feed-media'),
  '(f,2097152,"{image/jpeg,image/webp,image/gif}")', 'feed-media is private, 2 MB, JPEG / WebP / GIF');

-- ------------------------------------------------------------------- writing

select tests.act_as(:'anna_id');
select lives_ok(
  format($$ insert into storage.objects (bucket_id, name, owner_id, metadata)
            values ('feed-media', %L, auth.uid()::text, '{"mimetype":"image/jpeg"}') $$, tests.path(:'anna_id')),
  'she writes a photo into her own folder');
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name, metadata)
            values ('feed-media', %L, '{"mimetype":"image/jpeg"}') $$, tests.path(:'berit_id')),
  '42501', null, 'not into another member''s folder');
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name, metadata)
            values ('feed-media', %L, '{"mimetype":"image/jpeg"}') $$, format('%s/x.jpg', :'anna_id')),
  '42501', null, 'nor under a name the rules do not make');
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name, metadata)
            values ('feed-media', %L, '{"mimetype":"image/jpeg"}') $$, format('%s/a/%s.jpg', :'anna_id', gen_random_uuid())),
  '42501', null, 'nor deeper in a folder');
reset role;
select tests.act_as(:'nora_id');
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name, metadata)
            values ('feed-media', %L, '{"mimetype":"image/jpeg"}') $$, tests.path(:'nora_id')),
  '42501', null, 'a member without a finished profile writes nothing');
reset role;
select tests.act_as(:'hilde_id');
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name, metadata)
            values ('feed-media', %L, '{"mimetype":"image/jpeg"}') $$, tests.path(:'hilde_id')),
  '42501', null, 'nor an admin whose profile is hidden');
reset role;
update public.accounts set banned_at = now() where id = :'emma_id';
select tests.act_as(:'emma_id');
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name, metadata)
            values ('feed-media', %L, '{"mimetype":"image/jpeg"}') $$, tests.path(:'emma_id')),
  '42501', null, 'nor a banned one');
reset role;
update public.accounts set banned_at = null where id = :'emma_id';

-- ------------------------------------------------------------------ the posts

select tests.path(:'anna_id') as a1 \gset
select tests.path(:'anna_id') as a2 \gset
select tests.path(:'anna_id', 'gif') as a3 \gset
select tests.path(:'anna_id') as a4 \gset
select tests.path(:'anna_id') as a5 \gset
select tests.path(:'anna_id') as a6 \gset
select tests.path(:'anna_id') as lonely \gset
select tests.path(:'berit_id') as b1 \gset
select tests.object(:'a1');
select tests.object(:'a2');
select tests.object(:'a3', 'image/gif');
select tests.object(:'a4');
select tests.object(:'a5');
select tests.object(:'a6');
select tests.object(:'lonely');
select tests.object(:'b1');

select tests.act_as(:'anna_id');
select public.create_post(gen_random_uuid(), 'image', 'all', '  Mein Lesesessel  ', tests.imgs(:'a1', :'a2', :'a3')) as p_all \gset
select is((select kind || ':' || body from public.feed_posts where id = :'p_all'), 'image:Mein Lesesessel',
  'a photo post has the kind image and a trimmed caption');
reset role;
select is((select array_agg(path order by position) from public.feed_post_images where post_id = :'p_all'),
  array[:'a1', :'a2', :'a3'], 'its photos keep their order');
select is((select array_agg(media_kind order by position) from public.feed_post_images where post_id = :'p_all'),
  array['image', 'image', 'gif'], 'with their kind');
select tests.act_as(:'anna_id');
select is(public.create_post((select client_id from public.feed_posts where id = :'p_all'), 'image', 'all', 'x', tests.imgs(:'a4')),
  :'p_all'::uuid, 'the same client id returns the first post, idempotent');
select public.create_post(gen_random_uuid(), 'image', 'friends', null, tests.imgs(:'a4')) as p_friends \gset
select is((select body from public.feed_posts where id = :'p_friends'), null, 'the caption is optional');

select throws_ok(format($$ select public.create_post(gen_random_uuid(), 'image', 'all', 'x', %L::jsonb) $$, '[]'),
  '23514', 'feed_images_invalid', 'a photo post needs a photo');
select throws_ok(format($$ select public.create_post(gen_random_uuid(), 'image', 'all', 'x', null) $$),
  '23514', 'feed_images_invalid', 'null is none');
select throws_ok(format($$ select public.create_post(gen_random_uuid(), 'image', 'all', 'x', %L::jsonb) $$,
    (select tests.imgs(:'a1', :'a2', :'a3', :'a4', :'a5')::text)),
  '23514', 'feed_images_invalid', 'and at most four');
select throws_ok(format($$ select public.create_post(gen_random_uuid(), 'text', 'all', 'x', %L::jsonb) $$,
    (select tests.imgs(:'a5')::text)),
  '23514', 'feed_images_invalid', 'a text post holds none');
select throws_ok(format($$ select public.create_post(gen_random_uuid(), 'image', 'all', 'x', %L::jsonb) $$,
    (select tests.imgs(:'b1')::text)),
  '23514', 'feed_image_invalid', 'a photo from another member''s folder is refused');
select throws_ok(format($$ select public.create_post(gen_random_uuid(), 'image', 'all', 'x', %L::jsonb) $$,
    (select tests.imgs(tests.path(:'anna_id'))::text)),
  '23514', 'feed_image_missing', 'an object that was never uploaded too');
select throws_ok(format($$ select public.create_post(gen_random_uuid(), 'image', 'all', 'x', %L::jsonb) $$,
    (select tests.imgs(:'a4')::text)),
  '23514', 'feed_image_invalid', 'a photo another post already uses too');
select throws_ok(format($$ select public.create_post(gen_random_uuid(), 'image', 'all', 'x', %L::jsonb) $$,
    (select tests.imgs(:'a5', :'a5')::text)),
  '23514', 'feed_image_invalid', 'and one named twice in the same post');
select throws_ok(format($$ select public.create_post(gen_random_uuid(), 'image', 'all', 'x', %L::jsonb) $$,
    (select jsonb_build_array(jsonb_build_object('path', :'a5', 'width', 1200, 'height', 800, 'kind', 'gif'))::text)),
  '23514', 'feed_image_invalid', 'a JPEG that calls itself a GIF is refused');
select throws_ok(format($$ select public.create_post(gen_random_uuid(), 'image', 'all', 'x', %L::jsonb) $$,
    (select jsonb_build_array(jsonb_build_object('path', :'a5', 'width', 0, 'height', 800, 'kind', 'image'))::text)),
  '23514', 'feed_image_invalid', 'a size of 0 too');
select throws_ok(format($$ select public.create_post(gen_random_uuid(), 'image', 'all', 'x', %L::jsonb) $$,
    (select jsonb_build_array(jsonb_build_object('path', :'a5', 'width', 'breit', 'height', 800, 'kind', 'image'))::text)),
  '23514', 'feed_image_invalid', 'and one that is no number');
select throws_ok(format($$ select public.create_post(gen_random_uuid(), 'image', 'all', 'x', %L::jsonb) $$,
    '{"path": "x"}'),
  '23514', 'feed_images_invalid', 'a list is a list');
select is((select count(*)::int from public.feed_posts where author_id = :'anna_id'), 2, 'none of the refused ones left a post behind');
select throws_ok($$ select * from public.feed_post_images $$, '42501', null, 'the table has no grant: no member reads it');
select throws_ok($$ insert into public.feed_post_images (post_id, position, path, width, height, media_kind)
  values (gen_random_uuid(), 0, 'x', 1, 1, 'image') $$, '42501', null, 'and none writes it');
select public.create_post(gen_random_uuid(), 'image', 'all', 'x', tests.imgs(:'a5')) as p_five \gset
reset role;

-- ------------------------------------------------------------------- reading

reset role;
select tests.act_as(:'anna_id');
select is(tests.readable(:'a1', :'a2', :'a3', :'a4', :'a5', :'lonely'), 6, 'she reads all her own objects, an unposted one too');
reset role;
select tests.act_as(:'berit_id');
select is(tests.readable(:'a1', :'a2', :'a3'), 3, 'a friend reads the photos of an „Alle“ post');
select is(tests.readable(:'a4'), 1, 'and of a „Nur Freunde“ post');
select is(tests.readable(:'lonely'), 0, 'but not an object no post points at');
select is((select jsonb_array_length(public.feed_post(:'p_all') -> 'images')), 3, 'feed_post carries the photos');
select is((public.feed_post(:'p_all') #>> '{images,0,path}'), :'a1', 'in order');
select is((public.feed_post(:'p_all') #>> '{images,2,kind}'), 'gif', 'with their kind');
select is((select jsonb_array_length(x -> 'images') from jsonb_array_elements(public.feed_page('all')) x
            where x ->> 'id' = :'p_friends'), 1, 'and so does a page');
reset role;
select tests.act_as(:'clara_id');
select is(tests.readable(:'a1', :'a2', :'a3'), 3, 'a member who is no friend reads an „Alle“ post''s photos');
select is(tests.readable(:'a4'), 0, 'but not a „Nur Freunde“ post''s');
select throws_ok(format($$ select public.feed_post(%L) $$, :'p_friends'), 'P0002', 'feed_post_unavailable',
  'nor the post itself');
reset role;
select tests.act_as(:'emma_id');
select public.block_member(:'anna_id');
select is(tests.readable(:'a1'), 0, 'a member who blocked the author reads nothing of hers');
select public.unblock_member(:'anna_id');
reset role;
select tests.act_as(:'anna_id');
select public.block_member(:'dora_id');
reset role;
select tests.act_as(:'dora_id');
select is(tests.readable(:'a1'), 0, 'nor one she blocked');
reset role;
select tests.act_as(:'anna_id');
select public.unblock_member(:'dora_id');
reset role;
update public.accounts set banned_at = now() where id = :'emma_id';
select tests.act_as(:'emma_id');
select is(tests.readable(:'a1'), 0, 'a banned member reads nothing');
reset role;
update public.accounts set banned_at = null where id = :'emma_id';
select tests.act_as(:'nora_id');
select is(tests.readable(:'a1'), 0, 'nor one without a finished profile');
reset role;
set local role anon;
select is(tests.readable(:'a1', :'a2', :'a4'), 0, 'anon reads nothing');
reset role;

-- A post the Orga hides is unreadable for everybody but its author at once; brought back, it is there again.
select tests.act_as(:'olga_id');
select public.admin_hide_post(:'p_all', 'Test');
reset role;
select tests.act_as(:'berit_id');
select is(tests.readable(:'a1', :'a2', :'a3'), 0, 'a post the Orga hid is unreadable at once');
reset role;
select tests.act_as(:'anna_id');
select is(tests.readable(:'a1', :'a2', :'a3'), 3, 'for everybody but its author');
reset role;
select tests.act_as(:'olga_id');
select public.admin_unhide_post(:'p_all');
reset role;
select tests.act_as(:'berit_id');
select is(tests.readable(:'a1'), 1, 'and comes back with the post');
reset role;

-- The Orga reads „Alle“ photos as a member; a friends-only post's only through a report that is open.
select tests.act_as(:'olga_id');
select is(tests.readable(:'a1'), 1, 'the Orga reads an „Alle“ post''s photos like a member');
select is(tests.readable(:'a4'), 0, 'but not a friends-only post''s');
reset role;
select tests.act_as(:'berit_id');
select public.report_feed_item(:'p_friends', null, 'spam');
reset role;
select tests.act_as(:'olga_id');
select is(tests.readable(:'a4'), 1, 'until it is reported: then the Orga reads it');
select is((public.admin_report((select id from public.reports where post_id = :'p_friends')) #>> '{post,images,0,path}'), :'a4',
  'and admin_report lists the photos');
reset role;
update public.reports set resolved_at = now() where post_id = :'p_friends';
select tests.act_as(:'olga_id');
select is(tests.readable(:'a4'), 0, 'for as long as the report is open');
reset role;

-- ------------------------------------------------------------------- editing

select tests.act_as(:'anna_id');
select isnt(public.edit_post(:'p_all', null), null, 'the caption of a photo post may be taken away');
select is((select body from public.feed_posts where id = :'p_all'), null, 'it is gone');
select is(public.edit_post(:'p_all', null), null, 'the same again changes nothing');
reset role;
select is((select count(*)::int from public.feed_post_images where post_id = :'p_all'), 3, 'and the photos stay');
select tests.act_as(:'anna_id');
select public.create_post(gen_random_uuid(), 'text', 'all', 'Nur Text') as p_text \gset
select throws_ok(format($$ select public.edit_post(%L, '  ') $$, :'p_text'), '23514', 'feed_body_empty',
  'a text post''s words may not');
select throws_ok($$ select public.create_post(gen_random_uuid(), 'story', 'all', 'x') $$, '23514', 'feed_kind_invalid',
  'a kind that is not there yet is refused');
select is((select array_agg(x order by x) from public.my_feed_media() x),
  (select array_agg(n order by n) from storage.objects, lateral (select name n) q
    where bucket_id = 'feed-media' and split_part(name, '/', 1) = :'anna_id'),
  'my_feed_media names her objects');
reset role;
select tests.act_as(:'berit_id');
select is((select array_agg(x) from public.my_feed_media() x), array[:'b1'], 'and nobody else''s');
reset role;

-- ------------------------------------------------------------ the sweep

delete from public.chat_media_trash where bucket = 'feed-media';
select tests.act_as(:'anna_id');
select public.delete_post(:'p_all');
reset role;
select is((select array_agg(path order by path) from public.chat_media_trash where bucket = 'feed-media'),
  (select array_agg(p order by p) from unnest(array[:'a1', :'a2', :'a3']) p),
  'a deleted post queues its photos');
select is(public.chat_media_sweep_batch(100000, interval '24 hours', 'feed-media') @> array[:'a1', :'a2', :'a3'], true,
  'the sweep of feed-media names them');
select is(public.chat_media_sweep_batch(100000) @> array[:'a1'], false, 'the chat''s sweep does not');
select is(public.chat_media_sweep_batch(100000, interval '24 hours', 'feed-media') && array[:'a4'], false,
  'nor an object a post still points at');
update storage.objects set created_at = now() - interval '30 hours' where name in (:'lonely', :'a4');
select is(public.chat_media_sweep_batch(100000, interval '24 hours', 'feed-media') @> array[:'lonely'], true,
  'an upload no post points at is swept after a day');
select is(public.chat_media_sweep_batch(100000, interval '24 hours', 'feed-media') && array[:'a4'], false,
  'a photo of a post is never');
select throws_ok($$ select public.chat_media_sweep_batch(10, interval '1 hour', 'covers') $$, '23514', 'sweep_bucket_unknown',
  'a bucket the sweep does not own is refused');
select public.chat_media_sweep_done(array[:'a1', :'a2', :'a3']);
select is((select count(*)::int from public.chat_media_trash where bucket = 'feed-media'), 0, 'what was removed leaves the queue');

-- The Orga's delete, and an account's cascade, queue as well.
select tests.act_as(:'olga_id');
select public.admin_delete_post(:'p_friends');
reset role;
select is((select count(*)::int from public.chat_media_trash where path = :'a4' and bucket = 'feed-media'), 1,
  'the Orga''s delete queues its photos');
select tests.act_as(:'anna_id');
select public.delete_my_account();
reset role;
select is((select count(*)::int from public.chat_media_trash where path = :'a5' and bucket = 'feed-media'), 1,
  'and so does the deletion of her account');

-- ------------------------------------------------------------------- export

select tests.member('Fenna') as fenna_id \gset
select tests.path(:'fenna_id') as f1 \gset
select tests.object(:'f1');
select tests.act_as(:'fenna_id');
select public.create_post(gen_random_uuid(), 'image', 'all', 'Mein Foto', tests.imgs(:'f1')) as p_fenna \gset
select is((public.export_my_data() #>> '{feed_posts,0,images,0,path}'), :'f1', 'the export lists the photos of her posts');
select is((public.export_my_data() #>> '{feed_posts,0,images,0,width}'), '1200', 'with their size');
reset role;

select * from finish();
rollback;
