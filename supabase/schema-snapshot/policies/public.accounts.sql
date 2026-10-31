create policy accounts_admin_all on public.accounts as permissive for all to authenticated
  using (is_admin())
  with check (is_admin());

create policy accounts_select_own on public.accounts as permissive for select to authenticated
  using ((id = ( SELECT auth.uid() AS uid)));
