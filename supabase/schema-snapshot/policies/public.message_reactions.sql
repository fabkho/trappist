create policy message_reactions_delete_own on public.message_reactions as permissive for delete to authenticated
  using (((account_id = ( SELECT auth.uid() AS uid)) AND message_reaction_allowed(message_id)));

create policy message_reactions_insert_own on public.message_reactions as permissive for insert to authenticated
  with check (((account_id = ( SELECT auth.uid() AS uid)) AND message_reaction_allowed(message_id)));

create policy message_reactions_select_parties on public.message_reactions as permissive for select to authenticated
  using ((message_reaction_visible(message_id) OR ((account_id = ( SELECT auth.uid() AS uid)) AND message_reaction_allowed(message_id))));

create policy message_reactions_update_own on public.message_reactions as permissive for update to authenticated
  using (((account_id = ( SELECT auth.uid() AS uid)) AND message_reaction_allowed(message_id)))
  with check (((account_id = ( SELECT auth.uid() AS uid)) AND message_reaction_allowed(message_id)));
