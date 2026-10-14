-- The performance advisor's `unindexed_foreign_keys` (audit 2026-10-14, issue 10):
-- 22 of them. A foreign key with no index costs a sequential scan of the
-- referencing table every time the row it points at is deleted — and deleting a
-- row is exactly what `delete_my_account()` (one `delete from auth.users`, the
-- rest cascades), `delete_post()`, the comment deletes, the weekend deletes and
-- the conversation deletes do.
--
-- These are the ones on the three tables that grow with the circle's activity:
--
--   push_events      one row per push, swept after seven days; rows go through
--                    three cascades: her account (`actor`), a deleted comment,
--                    a deleted conversation
--   reports          one row per report; the Orga's list is already indexed by
--                    age, the four things a report points at are not — and each
--                    of them is deleted sooner or later (a member, a post, a
--                    comment, a conversation, an organiser's own account)
--   feed_poll_votes  one row per answer and member; the existing index starts at
--                    `post_id`, so the cascade from a member's account is a scan
--
-- Deliberately left (they hold a handful of rows, and nothing deletes them in
-- bulk): `invite_codes` (created_by, revoked_by, weekend_id), `invite_redemptions`
-- (weekend_id), `accounts` (banned_by, invite_code_id), `banned_emails` (banned_by),
-- `admin_log` (actor_id), `feed_posts` (hidden_by, pinned_by), `feed_comments`
-- (hidden_by, reply_to_id) and `feed_poll_votes`' `(option_id, post_id)` — that
-- one is served by the primary key, which starts at `option_id`.

create index push_events_actor_idx on public.push_events (actor);
create index push_events_comment_idx on public.push_events (comment_id);
create index push_events_conversation_idx on public.push_events (conversation_id);

create index reports_reported_idx on public.reports (reported_id);
create index reports_post_idx on public.reports (post_id);
create index reports_comment_idx on public.reports (comment_id);
create index reports_conversation_idx on public.reports (conversation_id);
create index reports_resolved_by_idx on public.reports (resolved_by);

create index feed_poll_votes_voter_id_idx on public.feed_poll_votes (voter_id);
