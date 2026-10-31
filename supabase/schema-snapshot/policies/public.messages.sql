create policy messages_select_parties on public.messages as permissive for select to authenticated
  using (conversation_party(conversation_id));
