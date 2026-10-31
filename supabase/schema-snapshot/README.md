# Schema snapshot

**Generated. Read-only. Never edit a file here.** The current definition of every database object
(functions, tables, policies, triggers, views, grants, pg_cron jobs, the realtime publication),
one file per object, so "what is `send_message` today" is one file, not the newest of 97 migrations.
The migrations in `supabase/migrations/` stay the source of truth; this folder is what they add up to.

| Path | Content |
| --- | --- |
| `functions/<schema>.<name>(<arg types>).sql` | `pg_get_functiondef`, one file per overload |
| `tables/<schema>.<table>.sql` | columns, constraints, indexes, RLS on/off, grants |
| `policies/<schema>.<table>.sql` | all RLS policies of a table (`public` and `storage`) |
| `triggers/<schema>.<table>.sql` | all triggers of a table |
| `views/` | views and materialized views (none yet) |
| `types/` | enums |
| `grants/` | schema, table, function, sequence and default privileges for anon, authenticated, service_role, public |
| `cron/jobs.sql` | pg_cron jobs: name, schedule, command |
| `realtime/publication.sql` | realtime publications and their tables |
| `extensions.sql` | installed extensions |

Left out on purpose: `auth`, `realtime`, `extensions` and the other platform schemas; versions, OIDs,
timestamps and data. From `storage` only what the app owns or relies on: the policies, triggers and grants
of `storage.objects`, and the grants of `storage.buckets`. The rest of `storage` is the platform's own and
differs between the hosted version and the local image. Same for publications: only `supabase_realtime`,
never the realtime platform's `supabase_realtime_messages_publication`, which gains a
`realtime.messages_YYYY_MM_DD` table every day. So the release's drift check compares like with like.

## Regenerate

After any migration, with the local stack up and migrated (`supabase start` or `supabase db reset`):

```sh
pnpm schema:snapshot   # from web/; or: node scripts/schema-snapshot/run.mjs
```

Commit the result with the migration. The PR check (`ci.yml`, after the migrations are applied in the
pgTAP job) fails with `git diff --exit-code supabase/schema-snapshot` when it is stale. The release
(`release.yml`) runs the same query read-only against production and warns (never fails) when production
differs from this folder, e.g. a dashboard change that never became a migration.

The query is `scripts/schema-snapshot/snapshot.sql`; `run.mjs` writes the files. The database is the
container of the `project_id` in `$SUPABASE_WORKDIR/supabase/config.toml` (default: this repo's), or
`$SNAPSHOT_DB_CONTAINER`.
