create policy autobuy_authors_select_own on public.autobuy_authors as permissive for select to authenticated
  using ((profile_id = ( SELECT auth.uid() AS uid)));
