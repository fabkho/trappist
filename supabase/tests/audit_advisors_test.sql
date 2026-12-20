-- The Supabase advisors the 2026-10-14 audit named (issue 10): the four functions' own search_path, an index for
-- the foreign keys on the tables that grow, and `auth.uid()` hoisted into an InitPlan in the ten policies that
-- read it bare.
--   supabase test db
--
-- This is the one place the *form* is asserted rather than a rule: none of the three shows up in a member's
-- answer, so no behavioural test can catch their return. Each case names exactly what is wrong — the function's
-- value, the index and the column it misses, the policy, its command or its expression — so a failure is
-- readable without opening the migration.

begin;
select plan(4);

-- ------------------------------------------------- 1. the functions' search_path

-- Exactly an empty path (`alter function … set search_path = ''`; the config reads `search_path=""`), not just
-- any value: an unqualified name in one of these bodies must not resolve against a session's path at all.
select is(
  (select coalesce(string_agg(p.proname || ' → ' || coalesce(p.proconfig::text, 'none'), ', ' order by p.proname), '')
     from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('touch_updated_at', 'push_devices_max', 'weekends_volume_next', 'reaction_emojis')
      and not (coalesce(p.proconfig, '{}') @> array['search_path=""']::text[])),
  '',
  'the four functions carry an empty search_path of their own');

-- ------------------------------------------------------ 2. the foreign keys

-- Name *and* columns: `create index if not exists` silences an index of the same name over other columns.
with wanted(name, columns) as (
  values
    ('buddy_read_cursors_member_idx', 'member_id'),
    ('buddy_read_marks_member_idx', 'member_id'),
    ('buddy_reads_conversation_idx', 'conversation_id'),
    ('buddy_reads_created_by_idx', 'created_by'),
    ('buddy_reads_source_post_id_key', 'source_post_id'),
    ('chat_group_members_added_by_idx', 'added_by'),
    ('chat_group_members_member_idx', 'member_id'),
    ('chat_group_rate_log_actor_idx', 'actor_id, created_at'),
    ('chat_groups_client_once', 'created_by, client_id'),
    ('chat_groups_source_post_id_key', 'source_post_id'),
    ('conversation_states_conversation_idx', 'conversation_id'),
    ('feed_poll_votes_voter_id_idx', 'voter_id'),
    ('messages_actor_idx', 'actor_id'),
    ('messages_buddy_read_idx', 'buddy_read_id'),
    ('messages_chapter_idx', 'chapter_id, created_at'),
    ('messages_chat_idx', 'conversation_id, created_at, id'),
    ('messages_subject_idx', 'subject_id'),
    ('push_events_actor_idx', 'actor'),
    ('push_events_comment_idx', 'comment_id'),
    ('push_events_conversation_idx', 'conversation_id'),
    ('reports_comment_idx', 'comment_id'),
    ('reports_conversation_idx', 'conversation_id'),
    ('reports_post_idx', 'post_id'),
    ('reports_reported_idx', 'reported_id'),
    ('reports_resolved_by_idx', 'resolved_by')
),
actual as (
  select c.relname as name,
         (select string_agg(a.attname, ', ' order by k.ord)
            from unnest(i.indkey::int2[]) with ordinality as k(attnum, ord)
            join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum) as columns
    from pg_index i
    join pg_class c on c.oid = i.indexrelid
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
)
select is(
  (select coalesce(string_agg(w.name || ' (' || w.columns || ')', ', ' order by w.name), '')
     from wanted w
     left join actual x on x.name = w.name
    where x.columns is distinct from w.columns),
  '',
  'the foreign keys on the tables that grow are indexed, over the right columns');

-- ------------------------------------ 3. the ten policies: table, command, roles

-- The policies the initplan migration touched, each one on its own table, for its own command, permissive, for
-- `authenticated`: `alter policy` must not have changed any of that.
with wanted(name, table_, command) as (
  values
    ('accounts_select_own', 'accounts', 'SELECT'),
    ('autobuy_authors_select_own', 'autobuy_authors', 'SELECT'),
    ('books_delete_own', 'books', 'DELETE'),
    ('books_insert_own', 'books', 'INSERT'),
    ('books_update_own', 'books', 'UPDATE'),
    ('message_reactions_delete_own', 'message_reactions', 'DELETE'),
    ('message_reactions_insert_own', 'message_reactions', 'INSERT'),
    ('message_reactions_update_own', 'message_reactions', 'UPDATE'),
    ('profiles_update_own', 'profiles', 'UPDATE'),
    ('screens_select_own', 'screens', 'SELECT')
),
actual as (
  select p.polname as name,
         c.relname as table_,
         case p.polcmd when 'r' then 'SELECT' when 'a' then 'INSERT' when 'w' then 'UPDATE' when 'd' then 'DELETE' else p.polcmd::text end as command,
         p.polroles::regrole[] as roles,
         p.polpermissive as permissive
    from pg_policy p
    join pg_class c on c.oid = p.polrelid
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
)
select is(
  (select coalesce(string_agg(w.name, ', ' order by w.name), '')
     from wanted w
     left join actual x on x.name = w.name
    where x.table_ is distinct from w.table_
       or x.command is distinct from w.command
       or x.roles is distinct from array['authenticated'::regrole]
       or x.permissive is distinct from true),
  '',
  'the ten policies are permissive, for authenticated, on their command');

-- ----------------------------------------------- 4. auth.uid() as an InitPlan

-- Not one bare `auth.uid()`: every mention in the ten policies' USING and WITH CHECK is inside a subquery, and
-- each policy still has that mention (a rewritten policy without `auth.uid()` at all is not a pass).
with mentioned(name, expr) as (
  select p.polname,
         coalesce(pg_get_expr(p.polqual, p.polrelid), '') || ' ' || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '')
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
),
counted as (
  select name,
         (length(expr) - length(replace(expr, 'auth.uid()', ''))) / length('auth.uid()') as plain,
         (length(expr) - length(replace(expr, 'SELECT auth.uid()', ''))) / length('SELECT auth.uid()') as plan
    from mentioned
)
select is(
  (select coalesce(string_agg(c.name || ' (' || c.plain || '/' || c.plan || ')', ', ' order by c.name), '')
     from counted c
    where c.plain <> c.plan or c.plan = 0),
  '',
  'every auth.uid() in the ten policies is an InitPlan, and one is there');

select * from finish();
rollback;
