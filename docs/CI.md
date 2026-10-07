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

## Playwright is not in CI

The e2e flows (`web/e2e`, 47 after the triage of the port plan, §1) run on a developer's machine:
`cd web && pnpm exec playwright install webkit && pnpm e2e` (about a minute with the default workers on an
18-core laptop, 3.2 minutes with `--workers=1`; the untrimmed 150 flows took 3.4 minutes). With the stack
running (`supabase start`, the same one pgTAP and Vitest use) it needs nothing else; `pnpm e2e --project host
--no-deps` runs the host flow alone. Use `TEST_DOMAIN=<yours>` when two checkouts or agents share the stack:
the run sweeps its own fixtures, and another run with the same domain would sweep yours.

It is **not** a CI job. Added to `backend` (which already has the stack) it would cost about **6 to 8 billed
minutes per pull request** that touches `web/**` or `supabase/**` (estimated, not measured on a runner):

| Step | Minutes |
| --- | --- |
| `playwright install --with-deps webkit` (browser plus the Ubuntu libraries; cached browsers do not cover the apt part) | ≈ 2 |
| Start the app (`nuxt dev`, cold Vite) and wait for it | ≈ 0.5 |
| 47 flows on `ubuntu-latest` (two cores: Playwright takes one worker; 3.2 minutes on one worker on a laptop) | 3 to 5 |

That is more than the roughly 3 minutes a check may cost, and it would roughly double the price of a web
pull request (5 → 11 or 13). If that ever changes (a bigger free pool, a cheaper way to run WebKit), the job is
`pnpm exec playwright install --with-deps webkit` and `pnpm e2e` after the Vitest step of `backend`, with
`NUXT_PUBLIC_SUPABASE_URL`/`_ANON_KEY` from `supabase status` (the Edge Functions `gifs` and `books` are
answered by the flows themselves, so the edge runtime stays off). Run `pnpm e2e` before merging a change to a critical journey, and
`workflow_dispatch` is the place to try a CI job first.

### The first e2e run of a checkout

Until the end of the port, the first full `pnpm e2e` of a fresh worktree failed two to five flows (a sign-in that
did not reach `/verify` in 5 s, an element that never became `ready`, no book suggestions, a chat that did not
go live) and an immediate second run passed 47 of 47. Not the stack: the Auth server answered every request in
under 1.2 s (p99 0.5 s), the only 429s were the per-address mail interval (`max_frequency`, the flows wait it
out), Edge Functions are stubbed in the browser, and a cold start of Postgres or Auth was not in the logs.

The cause was the dev server. A fresh worktree has no Vite cache (`node_modules/.cache/vite`), and Vite finds a
dependency when the first page importing it loads: `vaul-vue` and `thumbhash` with the first member sheet, `uqr`
with the Orga's invite page, `@supabase/supabase-js` with the first page at all. Each find re-optimises and
invalidates the dependency hash of everything already served, so a page being opened at that moment fails to
import its chunk ("Importing a module script failed") and the flow in its first steps times out. Nine workers
start flows in the first seconds, so one is always in the way, and which one is luck. The second run finds the
cache and nothing is discovered. `nuxi generate` had nothing to do with it except that a fresh worktree is where
it was run first.

The fix is in `web/nuxt.config.ts`: every package the app imports is in `vite.optimizeDeps.include`, so they are
bundled at server start and nothing is found later (a cold-cache run now logs one optimisation, at start, and
none during the flows). `web/tests/vite-deps.test.ts` fails when the app imports a package that is not in the
list. If a first run on a new checkout ever fails again, look for `dependencies optimized` in the dev server's
output (`stdout: 'pipe'` in `e2e/support/server.ts`) after the first flow has started.

## Keep Supabase awake

`.github/workflows/keepalive.yml` reads one row from the hosted database every 3 days (`17 6 */3 * *`, 06:17 UTC),
because the free Supabase plan pauses a project after 7 days without activity. It is one billed minute a run,
about 10 a month (it was daily, about 30). Days 31 and 1 can make two runs a day apart; the gap never exceeds 3 days.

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
| Keep-awake ping, per month | 30 | **10** |

Per month, as a rough scenario of 20 merged pull requests with 1.5 pushes each (30 runs, a tenth docs only
or tokens only): before about 30 × 6 + 20 × 6 = **300** plus 30 for the ping; after about 30 × 4.5 + 20 × 1 =
**155** plus 10 for the ping. The 5-day burst that hit the cap (≈ 290 minutes, database ≈ 190) would cost
about half.

The biggest remaining line is `backend` on every push to a pull request that touches `web/**` or `supabase/**`.
If the month runs short, merging fewer, larger pull requests or batching pushes (a draft pull request runs CI
too) is what saves most; a `workflow_dispatch` can replace the run on a doubtful merge.
