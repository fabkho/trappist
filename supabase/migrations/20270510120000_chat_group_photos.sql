-- The group picture (docs/plans/groups.md, G9; D11): a private bucket, one set_group_photo for the admins, the trash and the
-- sweep.
--
--   bucket chat-group-photos       private, 2 MB, image/jpeg | webp; {conversation}/photo-<ms>.jpg and its 256 px face
--                                  {conversation}/photo-<ms>-256.jpg, both cut on the admin's phone (as the avatars). The name
--                                  is the version, so a picture is never replaced in place and the service worker may keep it.
--   group_photo_conversation(name) the conversation a name belongs to, or null (the name's shape is checked first)
--   policies on storage.objects    select: an active member of the group (a member who left or was removed, a banned one and
--                                  everybody else read nothing); insert and delete: an active admin, in the group's folder
--   chat_groups.photo_path         unique: one object, one group
--   set_group_photo(conv, path)    an admin points the group at an uploaded, unused picture (its face must be there too), or
--                                  takes it away (null); the old pair goes to chat_media_trash; the line group_photo; the
--                                  members' lists refresh (group_changed)
--   chat_media_trash.bucket        += chat-group-photos; chat_media_sweep_batch sweeps it: a replaced or removed picture, a
--                                  deleted group's pictures (trigger on chat_groups), an upload nobody pointed at after a day
--
-- Rebuilt from their latest definitions: chat_media_sweep_batch (20270330120000_feed_photos.sql).

-- ------------------------------------------------------------------ bucket

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-group-photos', 'chat-group-photos', false, 2 * 1024 * 1024, array['image/jpeg', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create unique index chat_groups_photo_path_key on public.chat_groups (photo_path) where photo_path is not null;

-- ---------------------------------------------------------------- policies

-- The conversation of an object name `{uuid}/photo-<ms>[-256].jpg`; null for any other name.
create or replace function public.group_photo_conversation(p_name text)
returns uuid
language sql
immutable
set search_path = public, pg_catalog
as $$
  select case when p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/photo-[0-9]+(-256)?\.jpg$'
              then split_part(p_name, '/', 1)::uuid end;
$$;

revoke all on function public.group_photo_conversation(text) from public, anon;
grant execute on function public.group_photo_conversation(text) to authenticated;

create or replace function public.group_photo_readable(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select auth.uid() is not null
     and public.group_photo_conversation(p_name) is not null
     and public.group_member_active(public.group_photo_conversation(p_name), auth.uid());
$$;

create or replace function public.group_photo_writable(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select auth.uid() is not null
     and public.group_photo_conversation(p_name) is not null
     and public.group_active_role(public.group_photo_conversation(p_name), auth.uid()) = 'admin';
$$;

revoke all on function public.group_photo_readable(text) from public, anon;
revoke all on function public.group_photo_writable(text) from public, anon;
grant execute on function public.group_photo_readable(text) to authenticated;
grant execute on function public.group_photo_writable(text) to authenticated;

create policy chat_group_photos_select on storage.objects
  for select to authenticated
  using (bucket_id = 'chat-group-photos' and public.group_photo_readable(name));

create policy chat_group_photos_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'chat-group-photos' and public.group_photo_writable(name));

-- An admin takes back an upload she did not use (the crop was cancelled after the first object, say).
create policy chat_group_photos_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'chat-group-photos' and public.group_photo_writable(name));

-- ------------------------------------------------------------- the trash

alter table public.chat_media_trash drop constraint chat_media_trash_bucket;
alter table public.chat_media_trash add constraint chat_media_trash_bucket
  check (bucket in ('chat-media', 'feed-media', 'chat-group-photos'));

comment on table public.chat_media_trash is
  'Objects of chat-media, feed-media and chat-group-photos whose message, post or group picture is gone (deleted, replaced, '
  'or its owner''s account deleted): removed from storage by the Edge Function chat-media-sweep, then forgotten here. '
  'Only the service role reads it.';

-- A replaced or removed picture, or a deleted group: the photo and its face go to the queue.
create or replace function public.chat_groups_photo_trash()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if old.photo_path is not null and (tg_op = 'DELETE' or new.photo_path is distinct from old.photo_path) then
    insert into public.chat_media_trash (path, bucket)
    values (old.photo_path, 'chat-group-photos'),
           (regexp_replace(old.photo_path, '\.jpg$', '-256.jpg'), 'chat-group-photos')
    on conflict do nothing;
    if coalesce(current_setting('chat_media.kicked', true), '') <> 'on' then
      perform set_config('chat_media.kicked', 'on', true);
      perform public.chat_media_sweep_kick();
    end if;
  end if;
  return null;
end;
$$;

revoke all on function public.chat_groups_photo_trash() from public, anon, authenticated;

create trigger chat_groups_photo_trash
  after update of photo_path or delete on public.chat_groups
  for each row execute function public.chat_groups_photo_trash();

-- As in 20270330120000_feed_photos.sql, with a third bucket: a queued path something points at again (a group's photo or
-- face), or whose object is gone, is dropped from the queue; objects nothing points at, older than p_grace, are swept.
drop function public.chat_media_sweep_batch(integer, interval, text);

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
  if p_bucket is null or p_bucket not in ('chat-media', 'feed-media', 'chat-group-photos') then
    raise exception 'sweep_bucket_unknown' using errcode = 'check_violation';
  end if;

  delete from public.chat_media_trash t
   where t.bucket = p_bucket
     and ((p_bucket = 'chat-media' and exists (select 1 from public.messages m where m.media_path = t.path))
          or (p_bucket = 'feed-media' and exists (select 1 from public.feed_post_images i where i.path = t.path))
          or (p_bucket = 'chat-group-photos'
              and exists (select 1 from public.chat_groups g
                           where g.photo_path = t.path or regexp_replace(g.photo_path, '\.jpg$', '-256.jpg') = t.path))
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
         and not (p_bucket = 'chat-group-photos'
                  and exists (select 1 from public.chat_groups g
                               where g.photo_path = o.name or regexp_replace(g.photo_path, '\.jpg$', '-256.jpg') = o.name))
       order by 2
       limit greatest(p_limit, 1)
    ) x;
  return v_paths;
end;
$$;

comment on function public.chat_media_sweep_batch(integer, interval, text) is
  'For the Edge Function chat-media-sweep (service role only): the objects of bucket p_bucket (chat-media, the '
  'default, feed-media or chat-group-photos) to remove now (at most p_limit): paths queued in chat_media_trash, and '
  'objects nothing points at older than p_grace (default a day; a younger one may be an upload whose message, post or '
  'group is on its way). Never an object a message, a post or a group points at.';

revoke all on function public.chat_media_sweep_batch(integer, interval, text) from public, anon, authenticated;
grant execute on function public.chat_media_sweep_batch(integer, interval, text) to service_role;

-- ------------------------------------------------------- set_group_photo

create or replace function public.set_group_photo(p_conversation uuid, p_path text)
returns text
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_face text;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = 'insufficient_privilege';
  end if;

  perform public.group_lock(p_conversation);
  v_role := public.group_active_role(p_conversation, v_uid);
  if v_role is null then
    raise exception 'group_unavailable' using errcode = 'check_violation';
  end if;
  if v_role <> 'admin' then
    raise exception 'group_not_admin' using errcode = 'check_violation';
  end if;

  if p_path is not null then
    -- The photo's own name in this group's folder (not a face), uploaded together with its face, and nobody's yet.
    if public.group_photo_conversation(p_path) is distinct from p_conversation or p_path ~ '-256\.jpg$' then
      raise exception 'group_photo_invalid' using errcode = 'check_violation';
    end if;
    v_face := regexp_replace(p_path, '\.jpg$', '-256.jpg');
    if (select count(*) from storage.objects o
         where o.bucket_id = 'chat-group-photos' and o.name in (p_path, v_face)) <> 2 then
      raise exception 'group_photo_missing' using errcode = 'check_violation';
    end if;
    if exists (select 1 from public.chat_groups g where g.photo_path = p_path and g.conversation_id <> p_conversation) then
      raise exception 'group_photo_invalid' using errcode = 'check_violation';
    end if;
  end if;

  -- The same picture again says nothing.
  update public.chat_groups g set photo_path = p_path
   where g.conversation_id = p_conversation and g.photo_path is distinct from p_path;
  if found then
    perform public.group_system_line(p_conversation, 'group_photo', v_uid, null);
    perform public.group_changed(p_conversation);
  end if;
  return p_path;
end;
$$;

comment on function public.set_group_photo(uuid, text) is
  'An admin sets the group''s picture to p_path, an uploaded object `{conversation}/photo-<ms>.jpg` of bucket '
  'chat-group-photos whose face `…-256.jpg` is there too and no group uses, or takes it away (null). The old pair goes to '
  'chat_media_trash; the line group_photo, none when nothing changes; the members'' lists refresh. Returns the path. '
  'Raises not_signed_in, group_unavailable, group_not_admin, group_photo_invalid, group_photo_missing.';

revoke all on function public.set_group_photo(uuid, text) from public, anon;
grant execute on function public.set_group_photo(uuid, text) to authenticated;
