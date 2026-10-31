create policy screens_select_own on public.screens as permissive for select to authenticated
  using ((profile_id = ( SELECT auth.uid() AS uid)));
