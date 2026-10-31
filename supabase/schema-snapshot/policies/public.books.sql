create policy books_admin_all on public.books as permissive for all to authenticated
  using (is_admin())
  with check (is_admin());

create policy books_delete_own on public.books as permissive for delete to authenticated
  using ((profile_id = ( SELECT auth.uid() AS uid)));

create policy books_insert_own on public.books as permissive for insert to authenticated
  with check ((profile_id = ( SELECT auth.uid() AS uid)));

create policy books_select_gated on public.books as permissive for select to authenticated
  using (((profile_id = ( SELECT auth.uid() AS uid)) OR member_visible(profile_id)));

create policy books_update_own on public.books as permissive for update to authenticated
  using ((profile_id = ( SELECT auth.uid() AS uid)))
  with check ((profile_id = ( SELECT auth.uid() AS uid)));
