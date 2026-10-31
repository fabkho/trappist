# Agent rules for this repository

Read `web/AGENTS.md` first (UI, data layer, tests), then `docs/CI.md` (what runs when, and what it costs).

**E2E only when really necessary; never bloat CI with e2e.** A Playwright flow (`web/e2e/`) only for a
member-visible flow that no cheaper test (Vitest, pgTAP) can guard; prefer extending an existing flow over a
new spec file. Behaviour that lives in a rule, a query or a store belongs in Vitest or pgTAP. Do not dispatch
the CI `flows` job or any other Actions run on a branch unless the owner asked: Actions minutes are budgeted
(`docs/plans/ci-cost.md`).

**A migration that touches a hot table opens with `set lock_timeout = '3s';`** (`profiles`, `feed_posts`,
`messages`, `conversations`, `connections`, `push_events`, `reports`, …): a DDL that cannot get its lock then
fails in seconds instead of queueing every member's request behind it. A file that also builds an index or
backfills adds `set statement_timeout = '60s';`. `supabase db push` applies each file in its own transaction,
so a file that gives up rolls back cleanly and the release can be retried (audit 2026-10-14, row 7).

**The current definition of a database object is in `supabase/schema-snapshot/`** (generated, read-only, one file per
function, table, policy set, trigger set, grants, cron). After a migration run `pnpm schema:snapshot` (from `web/`, local
stack up and migrated) and commit the result; CI fails on a stale snapshot. Never edit the snapshot by hand.

**An applied migration is never edited.** `supabase db push` records each file's version and never reads it again, so
a change after the deploy reaches the local and CI stacks only and production keeps the old definition: the snapshot
then differs from production for good. Fix a migrated object with a new migration; the PR check fails when a pull
request modifies or deletes a file under `supabase/migrations/` (only additions pass, `.github/workflows/ci.yml`).
