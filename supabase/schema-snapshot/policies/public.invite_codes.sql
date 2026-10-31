create policy invite_codes_admin_all on public.invite_codes as permissive for all to authenticated
  using (is_admin())
  with check (is_admin());
