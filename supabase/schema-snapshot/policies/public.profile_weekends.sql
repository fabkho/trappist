create policy profile_weekends_admin_all on public.profile_weekends as permissive for all to authenticated
  using (is_admin())
  with check (is_admin());

create policy profile_weekends_select_gated on public.profile_weekends as permissive for select to authenticated
  using (((profile_id = ( SELECT auth.uid() AS uid)) OR member_visible(profile_id)));
