# CI: what runs when

GitHub Actions on the owner's private account has a fixed pool of 3,000 included minutes a month, shared by
all private repositories and capped at $0 (CI stops when the pool is empty). Every job is billed in whole
minutes, plus its own runner setup. `.github/workflows/ci.yml` therefore spends minutes where they buy
something.

| Event | What runs |
| --- | --- |
| Pull request | The jobs the changed paths call for (below). A new push, a force-pushed rebase or a re-run cancels the run still going for that pull request. |
| Push to `main` (a merge) | The static checks only: `nuxt generate` and the design-tokens check. **Not** the database job: the pull request already ran pgTAP and Vitest on the merge result. A run on `main` is never cancelled by the next merge. |
| `workflow_dispatch` | Everything once, by hand: Actions tab, or `gh workflow run CI --ref <branch>`. Use it after a burst of merges, or when two pull requests touching the schema went in close together. |
| Docs only (`*.md`, `docs/**`, `deploy/**`) | No run at all. |

A `what changed` job (about 6 seconds, one billed minute; skipped on a push to `main`) turns the changed files
into the jobs to run (`dorny/paths-filter`). Any change under `.github/` runs everything, so CI changes are
tested by CI.

| Changed path | Runs |
| --- | --- |
| `supabase/**`, `web/**` | `backend`: pgTAP and the Vitest data layer |
| `web/**` | `statics`: `nuxt generate` |
| `design/**`, `web/app/assets/css/tokens.generated.css`, `ios/Trappist/UI/Theme/Tokens.generated.swift` | `statics`: tokens check (regenerate, no diff) |
| `ios/**` otherwise, root files | only `what changed` (one minute) |

A pull request touching several of these runs the union. A skipped job counts as passed downstream and no
branch is protected by required checks, so a skip never blocks a merge.

## Jobs, and why they are shaped so

- **`backend`** boots one local Supabase stack and runs pgTAP, then Vitest. The stack leaves out what the
  suites never touch: Studio, imgproxy, the edge runtime, logs, vector, postgres-meta
  (`supabase start -x ...`). The push Edge Function is not served in CI, so `push-delivery.test.ts`
  skipped itself before and still does. The `supabase stop` step is gone: the runner is thrown away and the step
  cost about 20 s. Supabase's Docker images are **not** cached: in Libellus (same stack) restoring a
  `docker save` tarball measured slower than a plain pull. The pnpm store is cached through `setup-node`.
- **`statics`** holds the checks that take seconds (tokens, `nuxt generate`) in one job, because each job
  rounds up to a whole minute: two jobs were two minutes, the one job is one.
- Every job has a `timeout-minutes`, so a hung run cannot eat the pool.

## Keep Supabase awake

`.github/workflows/keepalive.yml` reads one row from the hosted database once a day (06:17 UTC), because the
free Supabase plan pauses a project after about a week without activity. It is one billed minute a day, about
30 a month. The free plan's pause limit is 7 days, so every 3 days (`17 6 */3 * *`, about 10 minutes a month)
would keep the project awake as well; the owner chose daily, so it stays daily.

## Estimated minutes

Measured on the runs of 4 Oct (billed minutes, each job rounded up): `backend` 3 min 30 s to 3 min 55 s → 4,
`web build` 30 s → 1, `tokens` 10 s → 1. Before, every run of the workflow (each push to a pull request, each
merge) cost **6**, whatever it changed. After, with the new boot step and no teardown `backend` should take
about 3 (estimated, not measured: CI could not start when this was written, see the pull request).

| | Before | After |
| --- | --- | --- |
| Pull request push, docs only | 6 | **0** |
| Pull request push, migration or pgTAP change | 6 | **4** (changes 1 + backend 3) |
| Pull request push, web change | 6 | **5** (changes 1 + backend 3 + statics 1) |
| Pull request push, design tokens only | 6 | **2** (changes 1 + statics 1) |
| Merge to `main`, code | 6 | **1** (statics) |
| Merge to `main`, docs only | 6 | **0** |
| Keep-awake ping, per month | 30 | 30 |

Per month, as a rough scenario of 20 merged pull requests with 1.5 pushes each (30 runs, a tenth docs only
or tokens only): before about 30 × 6 + 20 × 6 = **300** plus 30 for the ping; after about 30 × 4.5 + 20 × 1 =
**155** plus 30 for the ping. The 5-day burst that hit the cap (≈ 290 minutes, database ≈ 190) would cost
about half.

The biggest remaining line is `backend` on every push to a pull request that touches `web/**` or `supabase/**`.
If the month runs short, merging fewer, larger pull requests or batching pushes (a draft pull request runs CI
too) is what saves most; a `workflow_dispatch` can replace the run on a doubtful merge.
