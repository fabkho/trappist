create policy avatars_delete_own on storage.objects as permissive for delete to authenticated
  using (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));

create policy avatars_insert_own on storage.objects as permissive for insert to authenticated
  with check (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));

create policy avatars_select_own on storage.objects as permissive for select to authenticated
  using (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));

create policy avatars_update_own on storage.objects as permissive for update to authenticated
  using (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)))
  with check (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));

create policy chat_group_photos_delete on storage.objects as permissive for delete to authenticated
  using (((bucket_id = 'chat-group-photos'::text) AND group_photo_writable(name)));

create policy chat_group_photos_insert on storage.objects as permissive for insert to authenticated
  with check (((bucket_id = 'chat-group-photos'::text) AND group_photo_writable(name)));

create policy chat_group_photos_select on storage.objects as permissive for select to authenticated
  using (((bucket_id = 'chat-group-photos'::text) AND group_photo_readable(name)));

create policy chat_media_delete_own on storage.objects as permissive for delete to authenticated
  using (((bucket_id = 'chat-media'::text) AND (split_part(name, '/'::text, 2) = (( SELECT auth.uid() AS uid))::text)));

create policy chat_media_insert_own on storage.objects as permissive for insert to authenticated
  with check (((bucket_id = 'chat-media'::text) AND chat_media_writable(name)));

create policy chat_media_select_parties on storage.objects as permissive for select to authenticated
  using (((bucket_id = 'chat-media'::text) AND chat_media_readable(name)));

create policy feed_media_delete_own on storage.objects as permissive for delete to authenticated
  using (((bucket_id = 'feed-media'::text) AND (split_part(name, '/'::text, 1) = (( SELECT auth.uid() AS uid))::text)));

create policy feed_media_insert_own on storage.objects as permissive for insert to authenticated
  with check (((bucket_id = 'feed-media'::text) AND feed_media_writable(name)));

create policy feed_media_select on storage.objects as permissive for select to authenticated
  using (((bucket_id = 'feed-media'::text) AND feed_media_readable(name)));

create policy objects_not_banned on storage.objects as restrictive for all to authenticated
  using ((NOT caller_banned()))
  with check ((NOT caller_banned()));
