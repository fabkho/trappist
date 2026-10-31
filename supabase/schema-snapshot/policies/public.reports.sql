create policy reports_select_admin on public.reports as permissive for select to authenticated
  using (is_admin());
