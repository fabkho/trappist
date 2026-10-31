create policy profiles_admin_all on public.profiles as permissive for all to authenticated
  using (is_admin())
  with check (is_admin());

create policy profiles_select_gated on public.profiles as permissive for select to authenticated
  using (((id = ( SELECT auth.uid() AS uid)) OR member_visible(id)));

create policy profiles_update_own on public.profiles as permissive for update to authenticated
  using ((id = ( SELECT auth.uid() AS uid)))
  with check ((id = ( SELECT auth.uid() AS uid)));
