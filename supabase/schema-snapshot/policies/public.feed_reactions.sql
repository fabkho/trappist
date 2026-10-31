create policy feed_reactions_delete_own on public.feed_reactions as permissive for delete to authenticated
  using (((account_id = ( SELECT auth.uid() AS uid)) AND feed_may_react(post_id)));

create policy feed_reactions_insert_own on public.feed_reactions as permissive for insert to authenticated
  with check (((account_id = ( SELECT auth.uid() AS uid)) AND feed_may_react(post_id)));

create policy feed_reactions_select on public.feed_reactions as permissive for select to authenticated
  using ((feed_post_visible(post_id) AND member_visible(account_id)));

create policy feed_reactions_update_own on public.feed_reactions as permissive for update to authenticated
  using (((account_id = ( SELECT auth.uid() AS uid)) AND feed_may_react(post_id)))
  with check (((account_id = ( SELECT auth.uid() AS uid)) AND feed_may_react(post_id)));
