-- The Supabase advisors the 2026-10-14 audit named (issue 10): a search_path of
-- the four functions' own, an index for the foreign keys on the tables that grow,
-- and `auth.uid()` hoisted into an InitPlan in the ten policies that read it bare.
--   supabase test db
--
-- This is the one place the *form* is asserted rather than a rule: none of the
-- three shows up in a member's answer, so no behavioural test can catch their
-- return. Every case collects what is wrong into one string, so a failure names
-- the function, index or policy that slipped.

begin;
select plan(4);

-- ------------------------------------------------- 1. the functions' search_path

select is(
  (select coalesce(string_agg(p.proname, ', ' order by p.proname), '')
     from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('touch_updated_at', 'push_devices_max', 'weekends_volume_next', 'reaction_emojis')
      and not exists (
        select 1 from unnest(coalesce(p.proconfig, '{}')) cfg where cfg like 'search_path=%'
      )),
  '',
  'every function the advisor named carries a search_path of its own');

-- ------------------------------------------------------ 2. the foreign keys

select is(
  (select coalesce(string_agg(i.name, ', ' order by i.name), '')
     from (values
       ('feed_poll_votes_voter_id_idx'),
       ('push_events_actor_idx'),
       ('push_events_comment_idx'),
       ('push_events_conversation_idx'),
       ('reports_comment_idx'),
       ('reports_conversation_idx'),
       ('reports_post_idx'),
       ('reports_reported_idx'),
       ('reports_resolved_by_idx')
     ) as i(name)
    where not exists (
      select 1 from pg_indexes x where x.schemaname = 'public' and x.indexname = i.name
    )),
  '',
  'the foreign keys on the tables that grow are indexed');

-- ------------------------------------------ 3. the ten policies are still there

select is(
  (select coalesce(string_agg(w.name, ', ' order by w.name), '')
     from (values
       ('profiles_update_own'), ('accounts_select_own'),
       ('books_insert_own'), ('books_update_own'), ('books_delete_own'),
       ('message_reactions_insert_own'), ('message_reactions_update_own'), ('message_reactions_delete_own'),
       ('screens_select_own'), ('autobuy_authors_select_own')
     ) as w(name)
    where not exists (
      select 1
        from pg_policy p
        join pg_class c on c.oid = p.polrelid
        join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public'
         and p.polname = w.name
         and p.polroles::regrole[] = array['authenticated'::regrole]
         and p.polpermissive
    )),
  '',
  'the ten policies are permissive and granted to authenticated');

-- ----------------------------------------------- 4. auth.uid() as an InitPlan

select is(
  (select coalesce(string_agg(x.polname, ', ' order by x.polname), '')
     from (
       select p.polname,
              coalesce(pg_get_expr(p.polqual, p.polrelid), '') as qual,
              coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '') as check_
         from pg_policy p
         join pg_class c on c.oid = p.polrelid
         join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public'
          and p.polname in (
            'profiles_update_own', 'accounts_select_own',
            'books_insert_own', 'books_update_own', 'books_delete_own',
            'message_reactions_insert_own', 'message_reactions_update_own', 'message_reactions_delete_own',
            'screens_select_own', 'autobuy_authors_select_own'
          )
     ) x
    where (x.qual like '%auth.uid()%' and x.qual not like '%SELECT auth.uid()%')
       or (x.check_ like '%auth.uid()%' and x.check_ not like '%SELECT auth.uid()%')),
  '',
  'not one of the ten reads auth.uid() row by row');

select * from finish();
rollback;
