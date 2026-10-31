create policy feed_posts_select on public.feed_posts as permissive for select to authenticated
  using (((author_id = ( SELECT auth.uid() AS uid)) OR ((hidden_at IS NULL) AND member_visible(author_id) AND ((visibility = 'all'::text) OR feed_is_friend(author_id)))));
