-- A DDL that cannot get its lock fails fast instead of queueing members behind it (audit 2026-10-14, #7).
set lock_timeout = '3s';

-- The performance advisor's `auth_rls_initplan` (audit 2026-10-14, issue 10): ten
-- policies call `auth.uid()` bare, so the planner treats it as a per-row
-- expression and calls it once for every row the policy is asked about. Wrapped
-- in a scalar subquery it becomes an InitPlan: evaluated once per statement, the
-- same value for every row.
--
--   profiles_update_own          her own profile row (every PATCH)
--   accounts_select_own          her own account row (every request)
--   books_insert|update|delete_own
--   message_reactions_insert|update|delete_own
--   screens_select_own
--   autobuy_authors_select_own
--
-- The Feed's policies already read `(select auth.uid())` and are B's (#268); the
-- matching and shared_with policies are C's. Neither is touched here.
--
-- `alter policy` keeps the policy's name, its command and its roles (all
-- `authenticated`, all permissive) and changes nothing but the expression — the
-- rules are the rules, only the evaluation is hoisted. INSERT policies may only
-- carry WITH CHECK, which is why each one names exactly the clauses it has.

alter policy profiles_update_own on public.profiles
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

alter policy accounts_select_own on public.accounts
  using (id = (select auth.uid()));

alter policy books_insert_own on public.books
  with check (profile_id = (select auth.uid()));

alter policy books_update_own on public.books
  using (profile_id = (select auth.uid()))
  with check (profile_id = (select auth.uid()));

alter policy books_delete_own on public.books
  using (profile_id = (select auth.uid()));

alter policy message_reactions_insert_own on public.message_reactions
  with check (account_id = (select auth.uid()) and public.message_reaction_allowed(message_id));

alter policy message_reactions_update_own on public.message_reactions
  using (account_id = (select auth.uid()) and public.message_reaction_allowed(message_id))
  with check (account_id = (select auth.uid()) and public.message_reaction_allowed(message_id));

alter policy message_reactions_delete_own on public.message_reactions
  using (account_id = (select auth.uid()) and public.message_reaction_allowed(message_id));

alter policy screens_select_own on public.screens
  using (profile_id = (select auth.uid()));

alter policy autobuy_authors_select_own on public.autobuy_authors
  using (profile_id = (select auth.uid()));
