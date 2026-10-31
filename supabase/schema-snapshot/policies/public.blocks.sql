create policy blocks_select_own on public.blocks as permissive for select to authenticated
  using ((blocker_id = ( SELECT auth.uid() AS uid)));
