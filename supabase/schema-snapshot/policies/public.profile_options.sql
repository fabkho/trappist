create policy profile_options_read on public.profile_options as permissive for select to authenticated
  using (true);
