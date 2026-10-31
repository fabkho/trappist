create policy recommended_books_select_own on public.recommended_books as permissive for select to authenticated
  using ((profile_id = ( SELECT auth.uid() AS uid)));
