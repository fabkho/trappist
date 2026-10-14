-- The Feed, wave F3: photo posts (docs/plans/feed.md; owner's decisions of 2026-10-13: up to four photos per post,
-- images are not editable, the chat's pipeline and storage pattern).
--
--   feed_posts.kind            += image (1–4 photos and an optional caption)
--   feed_post_images           the photos of a post: position 0–3, path in the bucket, size, image | gif
--   bucket feed-media          private, 2 MB, image/jpeg | webp | gif; {author}/{uuid}.{jpg|webp|gif}
--   feed_media_readable(name)  who reads a photo: her own object, an object of a post feed_post_visible() lets her
--                              read, and the Orga an object of a post with an open report
--   feed_post_images(post)     the photos of a post as json, for feed_post (empty for a post she may not read)
--   create_post(…, p_images)   a photo post: each path in her folder, uploaded, unused; edit_post: a caption may be
--                              emptied on a photo post
--   my_feed_media()            her objects, for the account deletion (the data layer removes them through the Storage
--                              API before delete_my_account(), like my_chat_media())
--   chat_media_trash.bucket,   the sweep of chat-media takes feed-media too: a deleted post (its author's or the
--   chat_media_sweep_batch     Orga's, or her account) queues its files, and an upload no post points at is swept
--                              after a day
--   export_my_data             her posts' photos (paths, sizes, never the bytes)
--
-- Who reads a photo is the post's own rule, asked of the same function (feed_post_visible): the bucket is private and
-- the app asks for signed URLs (15 minutes), which the storage policy answers per object. A public bucket (like
-- `covers`) could not hold „Nur Freunde“: a URL, once known, would open for everybody, for ever. A hidden post
-- (Orga) is unreadable for everybody but its author at once; a block hides both ways; a deleted post deletes its files.
--
-- Rebuilt from their latest definitions: feed_post, admin_report (20270326120000_feed_comments_push.sql), create_post,
-- edit_post (20270325120000_feed.sql), chat_media_sweep_batch (20270303120000_chat_media_sweep.sql), export_my_data
-- (20270327120000_message_reply.sql).

-- ------------------------------------------------------------------- kind

alter table public.feed_posts drop constraint feed_posts_kind_known;
alter table public.feed_posts add constraint feed_posts_kind_known check (kind in ('text', 'image'));

comment on table public.feed_posts is
  'A post in the Feed (kinds text, image; later book, poll). visibility all = every member who passes member_visible, '
  'friends = the author''s accepted connections; edited_at is set when the body changes („bearbeitet“); pinned_at at '
  'most one row, only visibility all; hidden_at = hidden by the Orga (only the author still reads it). Written only by '
  'create_post / edit_post / delete_post and the Orga''s functions; read through RLS (feed_posts_select).';

-- --------------------------------------------------------------- the photos

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('feed-media', 'feed-media', false, 2 * 1024 * 1024, array['image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create table public.feed_post_images (
  post_id    uuid not null references public.feed_posts on delete cascade,
  position   smallint not null,
  path       text not null,
  width      integer not null,
  height     integer not null,
  media_kind text not null,
  primary key (post_id, position),
  constraint feed_post_images_position check (position between 0 and 3),
  constraint feed_post_images_size check (width between 1 and 10000 and height between 1 and 10000),
  constraint feed_post_images_kind check (media_kind in ('image', 'gif')),
  constraint feed_post_images_path_unique unique (path)
);

comment on table public.feed_post_images is
  'The photos of a post of kind image (1–4, position 0–3): the object in the private bucket feed-media '
  '({author}/{uuid}.{jpg|webp|gif}), its size in pixels, image (a photo, re-encoded on her phone: no EXIF) or gif. '
  'Never edited: a post''s photos stay as posted (delete the post instead). No grant: written by create_post, read '
  'through feed_post / feed_post_images.';

alter table public.feed_post_images enable row level security;
revoke all on public.feed_post_images from anon, authenticated;

-- ------------------------------------------------------------ the policies

-- She writes a photo into her own folder, as a complete, non-banned, non-hidden member.
create or replace function public.feed_media_writable(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select auth.uid() is not null
     and p_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|webp|gif)$'
     and split_part(p_name, '/', 1) = auth.uid()::text
     and public.member_visible(auth.uid())
     and not public.profile_hidden(auth.uid());
$$;

revoke all on function public.feed_media_writable(text) from public, anon;
grant execute on function public.feed_media_writable(text) to authenticated;

-- Who reads a photo: her own object (in her folder: also one not yet posted), an object of a post she may read
-- (feed_post_visible: the audience of the post, blocks, bans, a hidden post), and the Orga an object of a post with
-- an open report (the one way it reaches a friends-only post, like admin_report).
create or replace function public.feed_media_readable(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select auth.uid() is not null
     and (split_part(p_name, '/', 1) = auth.uid()::text
          or exists (select 1 from public.feed_post_images i
                      where i.path = p_name and public.feed_post_visible(i.post_id))
          or (public.is_admin()
              and exists (select 1 from public.feed_post_images i
                            join public.reports r on r.post_id = i.post_id and r.resolved_at is null
                           where i.path = p_name)));
$$;

revoke all on function public.feed_media_readable(text) from public, anon;
grant execute on function public.feed_media_readable(text) to authenticated;

create policy feed_media_select on storage.objects
  for select to authenticated
  using (bucket_id = 'feed-media' and public.feed_media_readable(name));

create policy feed_media_insert_own on storage.objects
  for insert to authenticated
  with check (bucket_id = 'feed-media' and public.feed_media_writable(name));

-- No update: a photo is never replaced. Deleting is hers (her folder), for the account deletion.
create policy feed_media_delete_own on storage.objects
  for delete to authenticated
  using (bucket_id = 'feed-media' and split_part(name, '/', 1) = (select auth.uid())::text);

-- Her objects, for the account deletion.
create or replace function public.my_feed_media()
returns setof text
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select o.name from storage.objects o
   where o.bucket_id = 'feed-media'
     and auth.uid() is not null
     and split_part(o.name, '/', 1) = auth.uid()::text
   order by o.name;
$$;

comment on function public.my_feed_media() is
  'The caller''s objects in feed-media (her photos), for the account deletion: the data layer removes them through '
  'the Storage API before delete_my_account().';

revoke all on function public.my_feed_media() from public, anon;
grant execute on function public.my_feed_media() to authenticated;

-- ------------------------------------------------------------ the sweep

-- The queue holds both buckets' paths now; the Edge Function takes one bucket at a time.
alter table public.chat_media_trash
  add column bucket text not null default 'chat-media'
    constraint chat_media_trash_bucket check (bucket in ('chat-media', 'feed-media'));

comment on table public.chat_media_trash is
  'Objects of chat-media and feed-media whose message or post is gone (deleted, or its author''s account deleted): '
  'removed from storage by the Edge Function chat-media-sweep, then forgotten here. Only the service role reads it.';

-- A deleted post (or a deleted photo row, her account's cascade): the files go to the queue, and the function is
-- asked once per transaction, however many posts that were.
create or replace function public.feed_post_images_trash()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  insert into public.chat_media_trash (path, bucket) values (old.path, 'feed-media') on conflict do nothing;
  if coalesce(current_setting('chat_media.kicked', true), '') <> 'on' then
    perform set_config('chat_media.kicked', 'on', true);
    perform public.chat_media_sweep_kick();
  end if;
  return null;
end;
$$;

revoke all on function public.feed_post_images_trash() from public, anon, authenticated;

create trigger feed_post_images_trash
  after delete on public.feed_post_images
  for each row execute function public.feed_post_images_trash();

-- As in 20270303120000_chat_media_sweep.sql, for the bucket p_bucket: queued objects whose owner row is gone and which
-- exist, then objects nothing points at older than p_grace (a message for chat-media, a feed_post_images row for
-- feed-media). A queued path something points at again, or whose object is gone, is dropped from the queue.
drop function public.chat_media_sweep_batch(integer, interval);

create function public.chat_media_sweep_batch(
  p_limit integer default 200, p_grace interval default interval '24 hours', p_bucket text default 'chat-media')
returns text[]
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_paths text[];
begin
  if p_bucket is null or p_bucket not in ('chat-media', 'feed-media') then
    raise exception 'sweep_bucket_unknown' using errcode = 'check_violation';
  end if;

  delete from public.chat_media_trash t
   where t.bucket = p_bucket
     and ((p_bucket = 'chat-media' and exists (select 1 from public.messages m where m.media_path = t.path))
          or (p_bucket = 'feed-media' and exists (select 1 from public.feed_post_images i where i.path = t.path))
          or not exists (select 1 from storage.objects o where o.bucket_id = p_bucket and o.name = t.path));

  select coalesce(array_agg(x.path order by x.since), '{}') into v_paths
    from (
      select t.path, t.queued_at as since
        from public.chat_media_trash t
       where t.bucket = p_bucket
      union
      select o.name, o.created_at
        from storage.objects o
       where o.bucket_id = p_bucket
         and o.created_at < now() - p_grace
         and not (p_bucket = 'chat-media' and exists (select 1 from public.messages m where m.media_path = o.name))
         and not (p_bucket = 'feed-media' and exists (select 1 from public.feed_post_images i where i.path = o.name))
       order by 2
       limit greatest(p_limit, 1)
    ) x;
  return v_paths;
end;
$$;

comment on function public.chat_media_sweep_batch(integer, interval, text) is
  'For the Edge Function chat-media-sweep (service role only): the objects of bucket p_bucket (chat-media, the '
  'default, or feed-media) to remove now (at most p_limit): paths queued in chat_media_trash, and objects nothing '
  'points at older than p_grace (default a day; a younger one may be an upload whose message or post is on its way). '
  'Never an object a message or a post points at.';

revoke all on function public.chat_media_sweep_batch(integer, interval, text) from public, anon, authenticated;
grant execute on function public.chat_media_sweep_batch(integer, interval, text) to service_role;

-- ------------------------------------------------------------------ the reads

-- The photos of post p_post as json [{path, width, height, kind}] in order, for a post the caller may read; [] for
-- one she may not (and for a post of another kind). feed_post is security invoker, the table has no grant.
create or replace function public.feed_post_images(p_post uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select case when public.feed_post_visible(p_post)
              then coalesce((select jsonb_agg(jsonb_build_object('path', i.path, 'width', i.width,
                                                                 'height', i.height, 'kind', i.media_kind)
                                              order by i.position)
                               from public.feed_post_images i where i.post_id = p_post), '[]'::jsonb)
              else '[]'::jsonb end;
$$;

comment on function public.feed_post_images(uuid) is
  'The photos of post p_post as [{path, width, height, kind}] in order; [] when she may not read the post.';

revoke all on function public.feed_post_images(uuid) from public, anon;
grant execute on function public.feed_post_images(uuid) to authenticated;

-- One post as the app draws it, as in 20270326120000_feed_comments_push.sql plus images.
create or replace function public.feed_post(p_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public, pg_catalog
as $$
declare
  v jsonb;
begin
  select jsonb_build_object(
           'id', p.id,
           'author_id', p.author_id,
           'author_name', a.name,
           'author_avatar_path', a.avatar_path,
           'author_updated_at', a.updated_at,
           'kind', p.kind,
           'visibility', p.visibility,
           'body', p.body,
           'created_at', p.created_at,
           'edited_at', p.edited_at,
           'pinned', p.pinned_at is not null,
           'hidden', p.hidden_at is not null,
           'mine', p.author_id = auth.uid(),
           'can_edit', p.author_id = auth.uid() and p.hidden_at is null,
           'my_reaction', (select r.emoji from public.feed_reactions r
                            where r.post_id = p.id and r.account_id = auth.uid()),
           'reactions', coalesce((select jsonb_object_agg(x.emoji, x.n)
                                    from (select r.emoji, count(*)::int as n
                                            from public.feed_reactions r
                                           where r.post_id = p.id group by r.emoji) x), '{}'::jsonb),
           'comment_count', public.feed_comment_count(p.id),
           'images', public.feed_post_images(p.id))
    into v
    from public.feed_posts p
    left join public.profiles a on a.id = p.author_id
   where p.id = p_id;
  if v is null then
    raise exception 'feed_post_unavailable' using errcode = 'no_data_found';
  end if;
  return v;
end;
$$;

comment on function public.feed_post(uuid) is
  'One post she may read: {id, author_id, author_name, author_avatar_path, author_updated_at, kind, visibility, '
  'body, created_at, edited_at, pinned, hidden, mine, can_edit, my_reaction, reactions {emoji: count}, '
  'comment_count, images [{path, width, height, kind}]}. Raises feed_post_unavailable (missing and not visible '
  'read the same).';

-- ------------------------------------------------------------------ her writes

-- As in 20270325120000_feed.sql, plus p_images: kind image holds 1–4 photos (each [{path, width, height, kind}]: a
-- path in her folder of feed-media that is uploaded and no post points at yet) and an optional caption; kind text
-- holds none.
drop function public.create_post(uuid, text, text, text);

create function public.create_post(
  p_client_id uuid,
  p_kind text,
  p_visibility text,
  p_body text,
  p_images jsonb default null)
returns uuid
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_body text := nullif(btrim(coalesce(p_body, ''), E' \t\n\r'), '');
  v_images jsonb := case when p_images is null or jsonb_typeof(p_images) = 'null' then '[]'::jsonb else p_images end;
  v_count integer;
  v_item jsonb;
  v_path text;
  v_kind text;
  v_mime text;
  v_id uuid;
  v_i integer;
  v_w integer;
  v_h integer;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if not public.member_visible(v_uid) then
    raise exception 'feed_not_allowed' using errcode = 'insufficient_privilege';
  end if;
  if public.profile_hidden(v_uid) then
    raise exception 'feed_author_hidden' using errcode = 'check_violation';
  end if;
  if p_client_id is null then
    raise exception 'feed_client_id_missing' using errcode = 'check_violation';
  end if;
  if p_kind is null or p_kind not in ('text', 'image') then
    raise exception 'feed_kind_invalid' using errcode = 'check_violation';
  end if;
  if p_visibility is null or p_visibility not in ('all', 'friends') then
    raise exception 'feed_visibility_invalid' using errcode = 'check_violation';
  end if;
  if p_kind = 'text' and v_body is null then
    raise exception 'feed_body_empty' using errcode = 'check_violation';
  end if;
  if char_length(v_body) > 2000 then
    raise exception 'feed_body_too_long' using errcode = 'check_violation';
  end if;
  if jsonb_typeof(v_images) <> 'array' then
    raise exception 'feed_images_invalid' using errcode = 'check_violation';
  end if;
  v_count := jsonb_array_length(v_images);
  if (p_kind = 'text' and v_count <> 0) or (p_kind = 'image' and v_count not between 1 and 4) then
    raise exception 'feed_images_invalid' using errcode = 'check_violation';
  end if;

  -- One post at a time per member: a retry finds the first and the limit cannot be raced past.
  perform pg_advisory_xact_lock(hashtextextended('feed_post:' || v_uid::text, 0));
  select p.id into v_id from public.feed_posts p where p.author_id = v_uid and p.client_id = p_client_id;
  if v_id is not null then
    return v_id;
  end if;
  if (select count(*) from public.feed_posts p
       where p.author_id = v_uid and p.created_at > now() - interval '24 hours') >= 20 then
    raise exception 'feed_rate_limited' using errcode = 'check_violation';
  end if;

  -- Each photo: a well-formed entry, a name the bucket's rules make in her own folder, an object that is there with
  -- a type that fits, and no other post using it.
  for v_i in 0 .. v_count - 1 loop
    v_item := v_images -> v_i;
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'feed_image_invalid' using errcode = 'check_violation';
    end if;
    v_w := case when v_item ->> 'width' ~ '^[0-9]{1,5}$' then (v_item ->> 'width')::integer end;
    v_h := case when v_item ->> 'height' ~ '^[0-9]{1,5}$' then (v_item ->> 'height')::integer end;
    if v_w is null or v_h is null or v_w not between 1 and 10000 or v_h not between 1 and 10000
       or coalesce(v_item ->> 'kind', '') not in ('image', 'gif') then
      raise exception 'feed_image_invalid' using errcode = 'check_violation';
    end if;
    v_path := v_item ->> 'path';
    v_kind := v_item ->> 'kind';
    if v_path is null
       or v_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|webp|gif)$'
       or split_part(v_path, '/', 1) <> v_uid::text
       or exists (select 1 from public.feed_post_images i where i.path = v_path)
       or (select count(*) from jsonb_array_elements(v_images) e where e ->> 'path' = v_path) > 1 then
      raise exception 'feed_image_invalid' using errcode = 'check_violation';
    end if;
    select o.metadata ->> 'mimetype' into v_mime
      from storage.objects o
     where o.bucket_id = 'feed-media' and o.name = v_path;
    if not found then
      raise exception 'feed_image_missing' using errcode = 'check_violation';
    end if;
    if (v_kind = 'gif' and v_mime is distinct from 'image/gif')
       or (v_kind = 'image' and v_mime not in ('image/jpeg', 'image/webp')) then
      raise exception 'feed_image_invalid' using errcode = 'check_violation';
    end if;
  end loop;

  insert into public.feed_posts (author_id, kind, visibility, body, client_id)
  values (v_uid, p_kind, p_visibility, v_body, p_client_id)
  returning id into v_id;

  for v_i in 0 .. v_count - 1 loop
    v_item := v_images -> v_i;
    insert into public.feed_post_images (post_id, position, path, width, height, media_kind)
    values (v_id, v_i, v_item ->> 'path', (v_item ->> 'width')::integer, (v_item ->> 'height')::integer,
            v_item ->> 'kind');
  end loop;
  return v_id;
end;
$$;

comment on function public.create_post(uuid, text, text, text, jsonb) is
  'The caller posts: kind text (a body of 1–2000 characters, trimmed) or image (1–4 photos p_images '
  '[{path, width, height, kind image|gif}] already uploaded into her folder of feed-media, and an optional caption), '
  'with visibility all | friends. Idempotent on p_client_id (a retry returns the first post). At most 20 per 24 h. '
  'Returns the post id. Raises feed_not_allowed, feed_author_hidden, feed_client_id_missing, feed_kind_invalid, '
  'feed_visibility_invalid, feed_body_empty, feed_body_too_long, feed_images_invalid (not 1–4 on an image post, any '
  'on a text post), feed_image_invalid (shape, size, name, type, used before), feed_image_missing (not uploaded), '
  'feed_rate_limited, not_signed_in.';

revoke all on function public.create_post(uuid, text, text, text, jsonb) from public, anon;
grant execute on function public.create_post(uuid, text, text, text, jsonb) to authenticated;

-- As in 20270325120000_feed.sql; the caption of a photo post may be taken away (a text post keeps 1–2000). The photos
-- never change.
create or replace function public.edit_post(p_id uuid, p_body text)
returns timestamptz
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_body text := nullif(btrim(coalesce(p_body, ''), E' \t\n\r'), '');
  v_row public.feed_posts;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  select * into v_row from public.feed_posts p where p.id = p_id and p.author_id = v_uid for update;
  if not found then
    raise exception 'feed_post_unavailable' using errcode = 'no_data_found';
  end if;
  if v_row.hidden_at is not null then
    raise exception 'feed_post_hidden' using errcode = 'check_violation';
  end if;
  if v_body is null and v_row.kind = 'text' then
    raise exception 'feed_body_empty' using errcode = 'check_violation';
  end if;
  if char_length(v_body) > 2000 then
    raise exception 'feed_body_too_long' using errcode = 'check_violation';
  end if;
  if v_body is not distinct from v_row.body then
    return null;
  end if;
  update public.feed_posts set body = v_body where id = p_id returning edited_at into v_row.edited_at;
  return v_row.edited_at;
end;
$$;

comment on function public.edit_post(uuid, text) is
  'The author changes her post''s text (1–2000, trimmed; a photo post''s caption may be emptied); edited_at is set '
  'when it changed. Only her own, not one the Orga hid. Never the photos. Returns edited_at, or null when the text '
  'is the same. Raises feed_post_unavailable, feed_post_hidden, feed_body_empty, feed_body_too_long, not_signed_in.';

-- ------------------------------------------------------------ the Orga's report

-- As in 20270326120000_feed_comments_push.sql, plus the photos of the reported post (the Orga reads them through
-- feed_media_readable while the report is open).
create or replace function public.admin_report(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_result jsonb;
begin
  perform public.require_admin();
  select jsonb_build_object(
           'id', r.id, 'reason', r.reason, 'note', r.note, 'created_at', r.created_at,
           -- Whether it came from a chat: never the chat. Admins cannot read it.
           'from_chat', r.conversation_id is not null,
           'from_post', coalesce(r.item_kind = 'post', false),
           'from_comment', coalesce(r.item_kind = 'comment', false),
           'post', case when r.item_kind = 'post'
                        then jsonb_build_object(
                               'id', r.post_id,
                               'excerpt', r.excerpt,
                               'body', fp.body,
                               'visibility', fp.visibility,
                               'created_at', fp.created_at,
                               'edited_at', fp.edited_at,
                               'hidden', fp.hidden_at is not null,
                               'pinned', fp.pinned_at is not null,
                               'deleted', r.post_id is null,
                               'images', coalesce((select jsonb_agg(jsonb_build_object(
                                                                      'path', i.path, 'width', i.width,
                                                                      'height', i.height, 'kind', i.media_kind)
                                                                    order by i.position)
                                                     from public.feed_post_images i
                                                    where i.post_id = r.post_id), '[]'::jsonb))
                   end,
           'comment', case when r.item_kind = 'comment'
                           then jsonb_build_object(
                                  'id', r.comment_id,
                                  'post_id', fc.post_id,
                                  'excerpt', r.excerpt,
                                  'body', fc.body,
                                  'created_at', fc.created_at,
                                  'edited_at', fc.edited_at,
                                  'hidden', fc.hidden_at is not null,
                                  'deleted', r.comment_id is null or fc.deleted_at is not null)
                      end,
           'resolved_at', r.resolved_at, 'resolved_by', r.resolved_by,
           'resolved_by_name', public.account_label(r.resolved_by),
           'reporter', case when rp.id is null then null
                            else jsonb_build_object('id', rp.id, 'name', rp.name, 'avatar_path', rp.avatar_path,
                                                    'updated_at', rp.updated_at) end,
           'reported', jsonb_build_object('id', dp.id, 'name', dp.name, 'avatar_path', dp.avatar_path,
                                          'updated_at', dp.updated_at, 'banned', public.is_banned(dp.id),
                                          'reports', (select count(*)::int from public.reports x
                                                       where x.reported_id = dp.id)))
    into v_result
    from public.reports r
    left join public.profiles rp on rp.id = r.reporter_id
    join public.profiles dp on dp.id = r.reported_id
    left join public.feed_posts fp on fp.id = r.post_id
    left join public.feed_comments fc on fc.id = r.comment_id
   where r.id = p_id;

  if v_result is null then
    raise exception 'admin_report_unavailable' using errcode = 'no_data_found';
  end if;
  return v_result;
end;
$$;

comment on function public.admin_report(uuid) is
  'One report: reason, note, created_at, from_chat (never the chat itself), from_post and post {id, excerpt (the '
  'text when she reported it), body (now; null once deleted), visibility, created_at, edited_at, hidden, pinned, '
  'deleted, images [{path, width, height, kind}] (read through signed URLs while the report is open)}, '
  'from_comment and comment {id, post_id, excerpt, body (null once deleted), created_at, edited_at, '
  'hidden, deleted} (a report about a friends-only post or a comment under one reaches the Orga only like this), '
  'resolved_at, resolved_by (+ name), reporter {id, name, avatar_path, updated_at} or null (she deleted her '
  'account), reported {id, name, avatar_path, updated_at, banned, reports}. Raises admin_report_unavailable, '
  'admin_only.';

revoke all on function public.admin_report(uuid) from public, anon;
grant execute on function public.admin_report(uuid) to authenticated;

-- ------------------------------------------------------------------ the export

-- As in 20270327120000_message_reply.sql with the notification switch of 20270329120000_mail_trouble.sql (orga_mail), plus the photos of her posts.

create or replace function public.export_my_data()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  return jsonb_build_object(
    'format', 'trappist-export-1',
    'exported_at', now(),

    'account', (
      select jsonb_build_object(
               'id', a.id,
               'email', u.email,
               'role', a.role,
               'is_host', a.is_host,
               'hidden', a.hidden,
               'in_suggestions', a.in_suggestions,
               'created_at', a.created_at,
               'terms_accepted_at', a.terms_accepted_at,
               'invite', case when i.id is null then null
                              else jsonb_build_object('code', i.code, 'label', i.label) end)
        from public.accounts a
        join auth.users u on u.id = a.id
        left join public.invite_codes i on i.id = a.invite_code_id
       where a.id = v_uid),

    'profile', (
      select jsonb_build_object(
               'name', p.name, 'job', p.job, 'birth_date', p.birth_date, 'city', p.city, 'lat', p.lat, 'lng', p.lng,
               'genres', coalesce(to_jsonb(p.genres), '[]'::jsonb), 'genre_other', p.genre_other,
               'bio', p.bio, 'avatar_path', p.avatar_path, 'wizard_step', p.wizard_step,
               'top_screens', coalesce(to_jsonb(p.top_screens), '[]'::jsonb),
               'top_screen_covers', coalesce((select to_jsonb(array_agg(s.poster order by s.position))
                                               from public.screens s where s.profile_id = v_uid), '[]'::jsonb),
               'reading_language', p.reading_language,
               'drinks', coalesce(to_jsonb(p.drinks), '[]'::jsonb), 'drink_other', p.drink_other,
               'emojis', coalesce(to_jsonb(p.emojis), '[]'::jsonb),
               'hobbies', coalesce(to_jsonb(p.hobbies), '[]'::jsonb), 'hobby_other', p.hobby_other,
               'reading_formats', coalesce(to_jsonb(p.reading_formats), '[]'::jsonb),
               'pets', coalesce(to_jsonb(p.pets), '[]'::jsonb),
               'sub_range', p.sub_range, 'sub_count', p.sub_count,
               'completed_at', p.completed_at, 'created_at', p.created_at, 'updated_at', p.updated_at)
        from public.profiles p
       where p.id = v_uid),

    'books', coalesce((
      select jsonb_agg(jsonb_build_object(
               'kind', b.kind, 'position', b.position, 'title', b.title, 'author', b.author, 'cover', b.cover, 'isbn', b.isbn, 'blurb', b.blurb,
               'created_at', b.created_at, 'updated_at', b.updated_at)
             order by b.kind desc, b.position)
        from public.books b
       where b.profile_id = v_uid), '[]'::jsonb),

    'screens', coalesce((
      select jsonb_agg(jsonb_build_object(
               'position', s.position, 'title', s.title, 'kind', s.kind, 'tmdb_id', s.tmdb_id, 'year', s.year,
               'poster', s.poster, 'created_at', s.created_at, 'updated_at', s.updated_at)
             order by s.position)
        from public.screens s
       where s.profile_id = v_uid), '[]'::jsonb),

    'autobuy_authors', coalesce((
      select jsonb_agg(jsonb_build_object(
               'position', x.position, 'name', x.name, 'ol_key', x.ol_key, 'top_work', x.top_work,
               'created_at', x.created_at, 'updated_at', x.updated_at)
             order by x.position)
        from public.autobuy_authors x
       where x.profile_id = v_uid), '[]'::jsonb),

    'weekends', coalesce((
      select jsonb_agg(jsonb_build_object(
               'title', w.title, 'volume', w.volume,
               'starts_on', w.starts_on, 'ends_on', w.ends_on, 'location', w.location)
             order by w.starts_on desc, w.title)
        from public.profile_weekends pw
        join public.weekends w on w.id = pw.weekend_id
       where pw.profile_id = v_uid), '[]'::jsonb),

    'connections', coalesce((
      select jsonb_agg(jsonb_build_object(
               'member_id', o.id, 'member_name', o.name, 'state', s.state,
               'requested_by_me', c.requester_id = v_uid,
               'created_at', c.created_at, 'responded_at', c.responded_at)
             order by c.created_at desc, c.id)
        from public.connections c
        join public.profiles o on o.id = public.connection_other(c, v_uid)
        cross join lateral (
          select case when c.status = 'declined' and c.addressee_id = v_uid then 'declined'
                      else public.connection_view(c, v_uid) end as state) s
       where v_uid in (c.requester_id, c.addressee_id)
         and s.state <> 'none'), '[]'::jsonb),

    'conversations', coalesce((
      select jsonb_agg(jsonb_build_object(
               'conversation_id', v.id,
               'member_id', o.id,
               'member_name', o.name,
               'created_at', v.created_at,
               'messages', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'from_me', m.sender_id is not distinct from v_uid,
                          'kind', m.kind,
                          'body', case when m.kind = 'phone_share' and m.sender_id is distinct from v_uid
                                       then null else m.body end,
                          'media', case when m.kind = 'media' then jsonb_build_object(
                                     'kind', m.media_kind, 'path', m.media_path, 'url', m.media_url,
                                     'width', m.media_width, 'height', m.media_height,
                                     'duration_ms', m.media_duration_ms, 'peaks', m.media_peaks) end,
                          'created_at', m.created_at,
                          'read_at', m.read_at,
                          -- The message this one answers (#r10): its id, or null.
                          'reply_to', m.reply_to)
                        order by m.created_at, m.id)
                   from public.messages m
                  where m.conversation_id = v.id), '[]'::jsonb))
             order by v.last_message_at desc, v.id)
        from public.conversations v
        left join public.profiles o
          on o.id = case when v.member_a = v_uid then v.member_b else v.member_a end
       where v_uid in (v.member_a, v.member_b)), '[]'::jsonb),

    'reactions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'conversation_id', m.conversation_id,
               'message_created_at', m.created_at,
               'message_from_me', m.sender_id is not distinct from v_uid,
               'emoji', r.emoji,
               'created_at', r.created_at)
             order by r.created_at, r.message_id)
        from public.message_reactions r
        join public.messages m on m.id = r.message_id
       where r.account_id = v_uid), '[]'::jsonb),

    'phone', (select ph.phone from public.member_phones ph where ph.profile_id = v_uid),

    'handles', (select jsonb_build_object('instagram', h.instagram, 'goodreads', h.goodreads,
                                          'reado', h.reado, 'tiktok', h.tiktok, 'fable', h.fable, 'bookie', h.bookie,
                                          'updated_at', h.updated_at)
                  from public.profile_handles h where h.profile_id = v_uid),

    'blocks', coalesce((
      select jsonb_agg(jsonb_build_object('member_id', o.id, 'member_name', o.name, 'created_at', b.created_at)
             order by b.created_at desc, o.id)
        from public.blocks b
        join public.profiles o on o.id = b.blocked_id
       where b.blocker_id = v_uid), '[]'::jsonb),

    'notification_prefs', (
      select jsonb_build_object('requests', n.requests, 'messages', n.messages, 'accepts', n.accepts,
                                'feed_comments', n.feed_comments, 'feed_replies', n.feed_replies,
                                'feed_reactions', n.feed_reactions, 'feed_poll_ended', n.feed_poll_ended,
                                'feed_pinned', n.feed_pinned, 'feed_friend_posts', n.feed_friend_posts, 'orga_mail', n.orga_mail,
                                'updated_at', n.updated_at)
        from public.get_notification_prefs() n),

    'push_devices', coalesce((
      select jsonb_agg(jsonb_build_object('created_at', s.created_at, 'user_agent', s.user_agent,
                                          'last_used_at', s.last_used_at)
             order by s.created_at, s.id)
        from public.push_subscriptions s
       where s.profile_id = v_uid), '[]'::jsonb),

    'feed_posts', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id,
               'kind', p.kind,
               'visibility', p.visibility,
               'body', p.body,
               'images', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'position', i.position, 'kind', i.media_kind, 'path', i.path,
                          'width', i.width, 'height', i.height)
                        order by i.position)
                   from public.feed_post_images i
                  where i.post_id = p.id), '[]'::jsonb),
               'created_at', p.created_at,
               'edited_at', p.edited_at,
               'pinned', p.pinned_at is not null,
               'hidden_by_orga', p.hidden_at is not null)
             order by p.created_at, p.id)
        from public.feed_posts p
       where p.author_id = v_uid), '[]'::jsonb),

    'feed_reactions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'post_created_at', p.created_at,
               'post_author_name', pa.name,
               'emoji', r.emoji,
               'created_at', r.created_at)
             order by r.created_at, r.post_id)
        from public.feed_reactions r
        join public.feed_posts p on p.id = r.post_id
        left join public.profiles pa on pa.id = p.author_id
       where r.account_id = v_uid), '[]'::jsonb),

    'feed_comments', coalesce((
      select jsonb_agg(jsonb_build_object(
               'post_created_at', p.created_at,
               'post_author_name', pa.name,
               'is_reply', c.parent_id is not null,
               'body', c.body,
               'created_at', c.created_at,
               'edited_at', c.edited_at,
               'deleted', c.deleted_at is not null,
               'hidden_by_orga', c.hidden_at is not null)
             order by c.created_at, c.id)
        from public.feed_comments c
        join public.feed_posts p on p.id = c.post_id
        left join public.profiles pa on pa.id = p.author_id
       where c.author_id = v_uid), '[]'::jsonb)
  );
end;
$$;

comment on function public.export_my_data() is
  'Everything the database holds about the caller as one JSON document (#21, format trappist-export-1): '
  'account (email, role, is_host, hidden, in_suggestions, consent, invite used), profile (her birth_date, job and the "Mehr über dich" fields included, among them Lese-Format, Haustiere and SuB-Höhe, top_screen_covers: the poster path of each top_screens title or null), books (top, hate, sub; with the path of each cover in covers), autobuy_authors (Auto-Buy-Autor:innen: name, Open Library key, best-known work), screens (Serien & Filme: title, TMDB kind and id, year, the path of the poster in covers), '
  'weekends (with the number she knows each by — her own export keeps the title too), connections (with the other member''s name; a request of hers that was declined reads '
  'requested), conversations with all their messages (a number another member shared is left out; a picture as its '
  'kind, its path in chat-media (a GIF from KLIPY: its address there, "url") and its size; a voice message its path, length in ms and waveform, never the audio; a reply the id of the message it answers, "reply_to", null otherwise), her reactions (the emoji and the message they are on: '
  'its conversation and time), her Feed posts (text, visibility, when posted and edited; a photo post its photos: kind, path in feed-media and size, never the bytes), her reactions on posts (the emoji, the post''s time and author) and her comments (text, whether a reply, when written and edited, the post''s time and author; one she deleted reads as deleted, without its text), her '
  'phone, her external links: Instagram, Goodreads, READO, TikTok, Fable, Bookie (handles), her blocks, notification settings (the Feed''s included), the devices she gets push notifications on (added, last '
  'confirmed, browser; never the address or keys). Never another member''s private data (no date of birth, '
  'no number), never reports. Raises not_signed_in.';
