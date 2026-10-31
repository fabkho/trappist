create policy conversations_select_parties on public.conversations as permissive for select to authenticated
  using (conversation_party(id));
