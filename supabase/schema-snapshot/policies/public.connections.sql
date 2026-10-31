create policy connections_select_parties on public.connections as permissive for select to authenticated
  using ((((addressee_id = ( SELECT auth.uid() AS uid)) OR ((requester_id = ( SELECT auth.uid() AS uid)) AND (withdrawn_at IS NULL))) AND member_visible(
CASE
    WHEN (requester_id = ( SELECT auth.uid() AS uid)) THEN addressee_id
    ELSE requester_id
END)));
