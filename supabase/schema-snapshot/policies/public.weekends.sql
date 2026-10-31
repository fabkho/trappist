create policy weekends_admin_all on public.weekends as permissive for all to authenticated
  using (is_admin())
  with check (is_admin());

create policy weekends_select_active on public.weekends as permissive for select to authenticated
  using (is_active);
