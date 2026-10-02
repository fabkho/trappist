-- Profile photos (spec 4.2 field 0, §5 storage; #9).
--
-- Public read: the photo is the member's face on the map, shown to every
-- complete member, and a public URL is what an <img> and the service worker
-- cache can use without signing every request. Write is the owner's alone, in
-- her own folder: `{user_id}/avatar.jpg`. The client crops to a square and
-- resizes to ≤ 1024 px before uploading, so a photo is well under the limit
-- here; the limit and the types are the storage API's to enforce, and it does
-- so before an object row is ever written.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2 * 1024 * 1024, array['image/jpeg', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- The first folder of the object path is the owner's id. Comparing the path
-- rather than `owner` keeps a member from writing into somebody else's folder
-- even with an object she owns, and makes the path itself the contract the
-- profile's avatar_path check repeats.

create policy avatars_insert_own on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy avatars_update_own on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy avatars_delete_own on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Upserting (replacing the photo) reads the existing row, so the owner needs
-- select on her own folder. Everyone else reads through the public URL, which
-- does not go through RLS — and cannot list the bucket.
create policy avatars_select_own on storage.objects
  for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
