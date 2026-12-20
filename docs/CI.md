# CI: what runs when

GitHub Actions for `fabkho/trappist` runs on GitHub-hosted runners: the repository is public and the repository variable
`CI_RUNNER=github` sends the heavy jobs straight to `ubuntu-24.04` (see "Runners"). Standard GitHub-hosted minutes on a
public repository do not draw from the owner's private-repository included-minute pool, but the workflows keep the same
budget discipline: every job is counted in whole runner minutes, rounded up per job, plus its own runner setup. So the
workflows start as few jobs as they can, decide what to run in the trigger (GitHub matches `paths` without a runner: a
skipped workflow costs nothing), and keep the one job a pull request needs under three minutes of wall time. Every job
runs on `ubuntu-24.04` (pinned: GitHub moves `ubuntu-latest` to Ubuntu 26 from 19 October 2026) and has a
`timeout-minutes`, so a hung run cannot eat the budget. The minute figures below are runner minutes ("billed" in the
older tables); on the public repository standard runners cost $0, but the figures remain the wall-time budget and the
cost if the repo were private again or on the Mac.

**E2E rule (owner, 2026-10-14): never bloat CI with e2e.** A Playwright flow only for a member-visible flow that
no cheaper test (Vitest, pgTAP) can guard; prefer extending an existing flow over a new spec file. The flows are
the largest single job of a release (about 9 billed minutes) and the only one that flakes, so a flow has to earn
its place (`docs/plans/ci-cost.md` has the inventory and the audit of the minutes).

| Event | Workflow → job | Billed minutes |
| --- | --- | ---: |
| Pull request touching `supabase/**`, `web/**` (not `web/e2e/**`, not Markdown) or `.github/**` | `ci.yml` → `check` | **3** |
| Pull request touching `design/**`, the two generated token files, either copy of the sign-in mail template, or its module for the mail hook | `tokens.yml` → `tokens` | 1 |
| Pull request touching only docs, Markdown, `deploy/` (but the template), `ios/` or root files | nothing | 0 |
| Push to `main` (a merge), code | `release.yml` → `release-please` (updates the release pull request) | 1 |
| … that also changed `web/pnpm-lock.yaml` | and `ci.yml` → `pnpm cache` | +1 |
| Push to `main`, only `docs/**`, `deploy/**` or Markdown | nothing | 0 |
| Release (merging the release pull request) | `release.yml` → `release-please` (tag, GitHub release), then `flows` (the 18 Playwright flows), then `deploy` | 11 (1 + 9 + 1) |
| Retry (`gh workflow run release.yml -f tag=…`, `migrations` on) | `release.yml` → `flows`, then `deploy` | 10 |
| Rollback (the same with `migrations` off) | `release.yml` → `deploy` only: a tag that already shipped pays nothing for the flows | 1 |
| Every Monday, only when `fabkho/ui` or `fabkho/chat` has a newer release than its pin | `package-bump.yml` → bump, then `ci.yml` → `check` (dispatched on each bump branch) | 1 + 3 per bump (1 when nothing is newer) |
| By hand: `gh workflow run CI --ref <branch>` / `gh workflow run tokens.yml --ref <branch>` | `check` / `tokens` | 3 / 1 |

A pull request touching both kinds of paths runs both workflows. A new push, a force-pushed rebase or a re-run
cancels the run still going for that pull request. No branch is protected by required checks, so a workflow
that did not start never blocks a merge. Any change under `.github/` runs `check`, so CI changes are tested by
CI (`tokens.yml` runs when its own file changes).

**No CI on `main`.** The pull request ran `check` on the merge result already. Two pull requests that touch
the schema and are merged close together can still clash: run `gh workflow run CI --ref main` after such a
burst, or before merging a release pull request when in doubt (3 minutes). A merge that changes the
lockfile runs only `pnpm cache` (below).

The release workflow, the release pull request and rollback are described in the README ("Production" →
"Releases"). The release pull request itself starts no CI: its files (`CHANGELOG.md`, `version.txt`,
`.release-please-manifest.json`) are outside both workflows' paths, and a pull request opened with the
workflow's own token starts no workflow anyway. That is why the user flows run in the release run instead
(`flows`, below), where the deploy waits for them.

## Runners: GitHub-hosted (`CI_RUNNER=github`), Mac only for a private repo

The repository `fabkho/trappist` is **public**. Its heavy jobs (`check` and `flows` in `ci.yml`, `flows` in `release.yml`)
run on GitHub-hosted `ubuntu-24.04`; the small jobs (`release-please`, `deploy`, `tokens`, `pnpm cache`) are hosted too.
The repository variable `CI_RUNNER=github` makes the callers skip the `runner` picker job and puts every heavy job
directly on `ubuntu-24.04`; set it with `gh variable set CI_RUNNER --body github`. `deploy` holds the production secrets
and never goes to a self-hosted machine.

**A self-hosted runner never serves a public repository** (a pull request from a fork could run its code on the Mac), so
the workflows enforce hosted for a public repo even if the variable is wrong: `ci.yml`/`release.yml` read `CI_RUNNER`,
and their `runs-on` expression only selects `["self-hosted", "trappist-mac"]` when `github.event.repository.private` is true
and `CI_RUNNER=self-hosted`; `runner.yml` also answers hosted whenever the repo is public. Do not set
`CI_RUNNER=self-hosted` on the public repository.

**Mac fallback (private only).** The old setup is kept working for a private mirror: the heavy jobs can run on the owner's
Mac self-hosted runner (`trappist-mac`, minutes free) when it is online and the repository is private, and on
`ubuntu-24.04` otherwise. GitHub has no native fallback for a self-hosted label (a job whose runner is off waits and is
cancelled after 24 hours), so `runner.yml` (a called workflow, about 5 s on `ubuntu-24.04`, one runner minute) picks
before the job runs by reading `RUNNER_HEARTBEAT`, which the Mac writes every minute
(`~/actions-runner-trappist/heartbeat.sh`, launchd agent `com.fabkho.trappist-runner-heartbeat`, only while the runner
process and Docker are up). Older than 3 minutes means GitHub-hosted; no admin token is stored in the repository, and a
broken heartbeat falls to the hosted side. **Override** (repository variable `CI_RUNNER`): `github` = always hosted (the
current setting); `auto` (or unset) = the heartbeat; `self-hosted` = always the Mac, only when the repo is private (no
picker job, so no hosted minute; jobs wait if it is off). A new run reads it; a running one does not change.

**The stack of a job.** The Mac also runs the owner's dev stack (`trappist`, ports 54321 …) and other worktrees'.
`.github/scripts/ci-stack.sh prepare` copies `supabase/` to `$RUNNER_TEMP`, with project id `trappist-ci` and ports
583xx (`SUPABASE_WORKDIR`), so a job never starts, stops or resets those, and removes a stack a killed job left. The
job removes its stack at the end (`stop`, self-hosted only). Flows run their dev server on port 4417 against that
stack's database (`SUPABASE_DB_URL`). Docker is OrbStack (a Docker context like the one the owner uses).

**One workspace, one checkout state.** Every job on the Mac shares one directory
(`~/actions-runner-trappist/_work/trappist/trappist`), and `actions/checkout` only resets what it looks at: a
`sparse-checkout` an earlier job left in it is **not** undone, so the next job checks out into a tree that is
missing most of its files. Release 1.22.0's `live-assets` job asked for one file
(`sparse-checkout: web/scripts/check-live-assets.mjs`, `sparse-checkout-cone-mode: false`); it did not clean up
after itself, and the next pull request's `check` died on `.github/scripts/ci-stack.sh: No such file or directory`
(run 38585462604, PR #247). No workflow uses `sparse-checkout` any more — the script it was there for is small, a
plain `fetch-depth: 1` checkout costs nothing — and every job that checks out on the Mac runs
`git sparse-checkout disable` right after the checkout: it is a no-op on a normal worktree and restores the files
a sparse one had hidden, so the state cannot be inherited again (a step, not an action: a local action's own file
would be one of the missing ones).

**Operating the runner** (the Mac, `~/actions-runner-trappist`, a launchd agent under the owner's user, so it runs
while he is logged in):

| What | Command |
| --- | --- |
| Status | `cd ~/actions-runner-trappist && ./svc.sh status`; `gh api repos/fabkho/trappist/actions/runners --jq '.runners[]\|{name,status,busy}'` |
| Stop (jobs go hosted within 3 minutes) | `./svc.sh stop` |
| Start | `./svc.sh start` |
| Stop the heartbeat too | `launchctl unload ~/Library/LaunchAgents/com.fabkho.trappist-runner-heartbeat.plist` (load to resume) |
| Update the runner | `./svc.sh stop`, download the new `actions-runner-osx-arm64` tarball over the directory, `./svc.sh start` (it also updates itself) |
| Remove | `./svc.sh stop && ./svc.sh uninstall`, `./config.sh remove --token $(gh api -X POST repos/fabkho/trappist/actions/runners/remove-token --jq .token)`; unload the heartbeat agent |
| A job's logs | the run's job log starts with "Runner name: trappist-mac"; the runner's own in `_diag/` |

Sleep is not prevented (the heartbeat stops with the Mac, and the jobs go hosted). To keep the Mac awake for jobs
use `caffeinate -s` or Energy settings.

## Jobs, and why they are shaped so

- **`check`** (`ci.yml`) is one job, so its minutes are rounded up once. In order:
  1. `supabase start` **in the background**, right after checkout and the CLI. It leaves out what the suites
     never touch: Studio, imgproxy, the edge runtime, logs, vector, postgres-meta (`-x ...`); the push Edge
     Function is not served in CI, so `push-delivery.test.ts` skips itself. The images come from GitHub's
     registry (`SUPABASE_INTERNAL_IMAGE_REGISTRY=ghcr.io`): the CLI's default, AWS's public registry,
     throttled nearly every run ("toomanyrequests: Rate exceeded"). Each line of its log carries the time.
     Supabase's images are **not** cached: in Libellus restoring a `docker save` tarball measured slower than
     a plain pull. The pgTAP image is pulled alongside.
  2. Meanwhile, at low priority (`nice`): `pnpm install`, `nuxt generate`, and the Vitest **unit** project
     (the files that import no stack fixture, about 370 tests in seconds). They are done about 40 seconds
     before the stack, so they cost no time; the pulls get the CPU first.
  3. Once the stack is up: pgTAP (`supabase test db`), then the Vitest **stack** project (the data layer
     and the stores against the real stack, three files at a time in CI (two locally), one module graph).
  4. After the snapshot check, still no stack: the **applied-migration guard** (seconds). It compares
     the merge tree with the base branch's tip and fails when a file under `supabase/migrations/` was
     modified or deleted; only additions pass (below). It runs after the stack steps on purpose: a
     failure before `supabase start` leaves "Wait for Supabase" waiting 300 s for a file nobody writes.

  The steps after the install run even if an earlier one failed, so one run reports every broken check.
  No `supabase stop`: the runner is thrown away anyway and the step cost about 20 s.
- **`pnpm cache`** (`ci.yml`, push to `main` with a changed `web/pnpm-lock.yaml` only) fetches the
  lockfile's packages into the pnpm store, which `setup-node` saves under `main`. A cache saved by a pull
  request is that pull request's own (`refs/pull/N/merge`), so without it every pull request missed, installed
  cold and uploaded 90 MB nobody reused. After this pull request is merged, run `gh workflow run CI --ref main`
  once (or wait for the next lockfile change) to fill it.
- **`tokens`** (`tokens.yml`) holds the checks that take seconds: the hosted sign-in mail is the local one
  (`cmp`), the design tokens are generated, not hand-edited (`design/build.mjs --check`), and the sign-in mail is
  generated from them too (`design/emails.mjs --check`: both copies, the text contrast, the size).
- **`release-please`**, **`flows`** and **`deploy`** (`release.yml`): README, "Releases". release-please is its
  own small job with write access and nothing else; `flows` runs the 47 user flows before anything goes
  out (below); `deploy` reads the `production` environment's secrets.

### Why the stack tests are fast enough

`check` has to stay under 180 s to cost 3 minutes and not 4. What took it there from 199 s (the old
`backend` job alone) while it took on the web build:

| Change | Where |
| --- | --- |
| Vitest split into `unit` (no stack, runs while the stack starts) and `stack` | `web/vitest.config.ts`, decided from each file's imports |
| `components` (Vue Test Utils in happy-dom, `web/tests/components/`: props-only components, a few ms) runs with `unit` under `pnpm test:unit` | `web/vitest.config.ts` |
| `isolate: false` for `stack`: the stores, data layer and supabase-js are imported once, not per file | locally 63 → 48 s, a sixth of the CPU |
| Fixture members sign in without a mail: `generateLink` (admin API) with the invite in the signup's metadata, `verifyOtp` by her own client. The database still checks the invite on signup and admits her on confirmation | `tests/support/member.ts` |
| `emailCooldown(email)` waits only the rest of 1.5 s after the last mail to that address, none when there was none; the sign-in tests take a fresh member each | `tests/support/stack.ts` |
| `stack` runs files side by side, two locally and three in CI (each test makes its own members, codes and weekends under a test domain) | locally 38 → 21 s; in CI 37 → 32 s from two to three |
| pnpm cache filled under `main`; images from ghcr.io; the pgTAP image pre-pulled; install, build and unit tests under `nice` | `ci.yml` |

The mailed paths are still walked end to end: `signup.test.ts` (invite, mailed code, confirmation) and
`sign-in.test.ts` (mailed code, mistyped code, the resend limit).

## The schema snapshot and the drift check

`supabase/schema-snapshot/` is the current definition of every database object, generated by
`scripts/schema-snapshot/` (one catalog query, `docker exec`, about 1 s). `check` runs it right after pgTAP, on the
stack the migrations just built, and fails when `git diff` finds a change (no extra job or run). The `deploy` job of
`release.yml` runs the same query against production (`supabase db query --linked`, read-only) right after
"Migrations", diffs it with the snapshot of the tag and adds `supabase db diff --linked --use-pg-delta`; drift is a
`::warning::` and a step summary, never a failed deploy (a dashboard change, grants included, that no migration made).
Nothing runs against production in a PR.

The query records only what the app owns or relies on, because the platform's half drifts with Supabase's
hosted images, not with a migration: from `storage` nothing but the grants of `storage.objects` and
`storage.buckets` (hosted storage carries `iceberg_*`, `buckets_vectors` and friends in a different version
than the local image), and from the publications only `supabase_realtime` (the realtime platform's
`supabase_realtime_messages_publication` gains a `realtime.messages_YYYY_MM_DD` table every day).
`extensions.sql` holds what `pg_extension` says, so an extension the dashboard enables
(`hypopg` and `index_advisor`, the Index Advisor) needs its migration like any other object.

**An applied migration is never edited.** `supabase db push` records each file's version in
`supabase_migrations.schema_migrations` and never reads the file again, so an edit after the deploy changes
only the local and CI stacks and production keeps the old definition: the drift stays until the next migration
restates it (PR #312 edited a comment inside `public.matching_compare` that way and the drift check found it
three weeks later). `check` fails a pull request that modifies or deletes a file under `supabase/migrations/`
(the base branch's tip against the merge tree, `git diff --name-status`, seconds); additions pass. No escape
hatch: a wrong migration is corrected by a new one. It does not catch the sibling problem, a new migration whose
version sorts *below* one that is already applied: production then applies it last and a fresh stack replays it
in version order, so column order and alike diverge for good.

## Playwright runs on a release

The e2e flows (`web/e2e`: 18 WebKit flows and one Chromium flow that stays local, since the e2e diet of 2026-10-14, `docs/plans/ci-cost.md` §2 and §10; there were 66 before it) run on a developer's machine:
`cd web && pnpm exec playwright install webkit chromium && pnpm e2e` (55 seconds with the default workers on an
18-core laptop; the 66 flows before the diet took 2.6 minutes). With the stack
running (`supabase start`, the same one pgTAP and Vitest use) it needs nothing else; `pnpm e2e e2e/map.spec.ts` runs one file. A run takes a lock on the stack for its length and lets the next one start
when it is done (`e2e/support/run-lock.ts`; `E2E_NO_LOCK=1` skips it when the stack is nobody else's), so a
shared machine runs the suite in turn rather than side by side. A run's fixtures sit under its checkout's own
test domain (`c-<hash>.test`, from the checkout's path; `TEST_DOMAIN=<yours>` overrides it for a second run of
the same checkout), so two checkouts never sweep each other's members.

It runs in CI in **`release.yml`'s `flows` job**, before the deploy: red, and the release ships nothing. CI installs WebKit only, so the one
Chromium project (`voice-record`: recording a voice message with a fake microphone, `playwright.config.ts`) is left out there unless `E2E_CHROMIUM=1`;
receiving and playing a voice message is a WebKit flow and runs in the gate.
Once per release, about **9 billed minutes** — not per pull request, where it would take a web one from 3
to 9 or 11 minutes, and not on the release pull request at all (a pull request release-please opens with
the run's own token starts no workflow, above).

Measured on the job's first run (37752443208, 8 Oct 2026, `ubuntu-24.04`, the stack's images pulled cold; 47 flows then, 18 now, to be timed on the runner at the next release, so every billed-minute figure for `flows` in this file is the old one until then):

| Step | Time |
| --- | --- |
| Set up the job, checkout, the Supabase CLI, pnpm and Node | 18 s |
| `supabase start` (image pulls; no cache, unlike `check`'s stack) | 85 s |
| Install web (the pnpm store is cached) | 6 s |
| `playwright install --with-deps webkit` (the browser was cached; the Ubuntu libraries are not) | 38 s |
| 47 flows (before the e2e diet), one worker on two cores | **6.0 min** |
| The job, billed | **9 min** |

The flows take about twice what they take on a laptop's many cores, and `check`'s 3-minute budget is what
**The first three runs of this job each failed on the same single flow**, and each one skipped `deploy`: the
flow that drags the sheet (`sheet.spec.ts`, "a finger takes the sheet up to large, down to medium and away"; the e2e diet left the sheet's touch flow alone — `web/e2e/sheet.spec.ts` — and dropped the rest of that file, the detent maths is `tests/sheet-drag.test.ts`)
was left at `data-detent="large"` where it wants `medium` — with `vaul-dragging` still on the sheet, which is
the state Vaul holds *while* a finger drags, and green on a laptop 49 of 49 the same day. Not the runner's
speed: a slower drag is not what it takes (a run under sixteen busy loops on an eighteen-core laptop
reproduces nothing). WebKit on Linux turns that second drag into a **native** one — the flow's first drag
crosses her head, which selects her name and the line under it (65 characters, `selectstart`), and the second
drag on the grabber drags that selection. A platform drag takes the pointer sequence away with it: no
`pointermove`, no `pointerup`, so Vaul never sees the release, never takes `vaul-dragging` off, and no detent
follows. Forty lines of plain HTML in `mcr.microsoft.com/playwright` show all of it.

The fix is in the sheet, since a member could have hit it: nothing in it is text to select (`user-select:
none`, as the chat's bubbles and every `UiButton` already do) and no native drag starts while it is open
(`MemberSheet.vue`, `noNativeDrag` — that second part is also what covers a selection the page was left with
somewhere else, which a drag across the dim makes out of the map's labels). The flow stops writing the
distance between the detents down and reads it off the sheet (`--detent-medium`, `--detent-large`: 330 px was
the height on a laptop, not on the runner), takes a pointer move every 12 px rather than one leap, and waits
for `vaul-dragging` to be gone after every drag — a drag that does not end now says so, instead of looking
like a detent that was asserted too early.

The 1.5.0 gate (run 38184876904) failed three flows that had gone stale rather than broken. Two followed #128 the
same day it landed and still opened Mein Profil through the tab bar after saving a section — the save stays on
`/profil/bearbeiten` now, and that screen carries none, so both lead up through the page's own `profileEdit.back`
(`book-search.spec.ts` and `edit-optimistic.spec.ts`, today one flow in `edit-optimistic.spec.ts`; twice, after the online save and after the offline one, whose quiet
line "Wird gespeichert, sobald du wieder online bist." stands on Mein Profil alone). The third was arithmetic: the
sheet's flow expected the age `extract(year from age(birth_date))`, which counts from the *session's* day — UTC on
the runner — while the app shows `public.age_from` on the German day; on her birthday between 00:00 and 02:00 German
time the two differ by a year („30 · Hamburg“ against the 31 the sheet had). A flow that wants an age asks for it on
the German day now, and `wizard.spec.ts` counts its member's age from her birthday instead of `getFullYear() - 1990`,
which was wrong on every day before 15 June.

`web/playwright.config.ts` carries the guard this file suggested: `retries: process.env.CI ? 1 : 0`. A safety
net under the gate, not the fix — the gate reports a flake instead of holding the release, and locally a
retry would only hide the same thing from the person who can look at it.

A `workflow_dispatch` run with `migrations` on runs the flows again (a retry); one with `migrations` off —
the rollback path — skips them, so an emergency rollback is never held up by a flow failing on an older
release. Knowingly, that is also the path that deploys a tag whose flows flaked.

### The same flows on a branch

`release.yml` can only run the flows against what is already on `main` (a tag), so a flow that fails there is
found on a release, with the deploy stopped — three times in a row, above, which is what `ci.yml`'s `flows` job
is for. It runs by hand on any branch, with the same stack, the same WebKit and the same `pnpm e2e` as the
gate:

```sh
gh workflow run CI --ref <branch> -f flows=true
gh workflow run CI --ref <branch> -f flows=true -f flows_args='--project flows --repeat-each 5'
gh workflow run CI --ref <branch> -f flows=true -f flows_trace=true
```

`flows_args` is handed to Playwright as it stands (through the environment, not into the script), so a whole
project or a repeat is one run rather than a dispatch each — mind `globalTimeout`: the full suite at
`--repeat-each 2` is about the 15 minutes it allows. `flows_trace` records a trace of what failed (`pnpm exec
playwright show-trace <file>` in `web/test-results`; the whole `web/test-results` is uploaded either way, seven
days). A push and a pull request run no part of it: the same ~9 billed minutes as the gate, which is why the
owner keeps them off checks.
This job is also where a flow that only fails in CI gets reproduced and fixed before a release pays for it
twice: the browser there is WebKit on Linux, not WebKit on macOS, and the runner has two cores where a laptop
has eighteen (the sheet flow, above, failed on every release run until it was fixed). Run `pnpm e2e` by hand
(the first paragraph of this section) before merging a change to a critical journey all the same.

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

## The package bumps

`.github/workflows/package-bump.yml` runs on Mondays (05:23 UTC) and by hand. For each of the two shared packages,
`@fabkho/ui` (the UI base) and `@fabkho/chat` (the chat layer), it reads the tag `web/package.json` pins
(`github:fabkho/<name>#vX.Y.Z`) and the newest non-draft, non-pre-release of that repository. If the release is
newer, `.github/scripts/package-bump.sh` runs `pnpm add -E "@fabkho/<name>@github:fabkho/<name>#<tag>"`, checks that only
`web/package.json` and `web/pnpm-lock.yaml` changed, and opens `chore(web): bump @fabkho/<name> to <tag>` on
`chore/<ui|chat>-bump-<tag>` with the release notes in the body: one pull request per package, each from the same
commit of `main`. Nothing newer, or a branch that already has a pull request (open or closed): that package ends
without a change; one package failing does not stop the other (the job then fails). `DRY_RUN=1 .github/scripts/package-bump.sh`
(from a clean checkout, `gh` logged in) prints the plan for each package and the pull request body, changes nothing
that stays and pushes nothing; `.github/scripts/package-bump.sh @fabkho/chat` does only the one named. It needs no
secret: `GITHUB_TOKEN` (contents, pull-requests, actions write) opens the pull requests, and both repositories are public.

A pull request opened with `GITHUB_TOKEN` starts no workflow, so the job dispatches `ci.yml` on its branch itself
(`gh workflow run ci.yml --ref <branch> -f flows=false`: the one event a `GITHUB_TOKEN` may start). That is one `check` run, 3 billed
minutes, per bump, which is the CI the bump gets; a bump the owner does not want is closed and its run cancelled.
If the dispatch ever fails, dispatch it by hand (`gh workflow run CI --ref chore/<ui|chat>-bump-<tag>`). The job itself is
one billed minute a week, nothing more in weeks without a release.

The owner reviews and merges (never automatic). The app keeps the tag it runs until that merge: a bump is a
checklist, the package's `CHANGELOG.md` and the pull request's release notes. Why not the alternatives: Dependabot's npm
updater documents no support for `github:` git dependencies (its issues on git and pnpm dependencies report failures),
and Renovate follows such tags (`github-tags` datasource) but needs its GitHub App installed on each repository, a
grant the owner has not given; the scheduled job is the simplest of the three that needs no secret and no install.

## Measured minutes

Before: the 19 pull request runs of 6–7 October 2026 (`ci.yml` with `what changed`, `backend`, `statics`), medians.
After: this pull request's own runs (#82), each a commit further; `tokens` ran in all of them because the pull
request changes `tokens.yml`, which an ordinary pull request does not.

| Job | Before: wall → billed | After: wall → billed |
| --- | --- | --- |
| `what changed` | 5 s → 1 | gone (trigger `paths`) |
| `backend` (pgTAP, Vitest) | 199 s (182–243) → 4 | — |
| `statics` (nuxt generate, tokens) | 33 s → 1 | — |
| `check` (nuxt generate, unit Vitest, pgTAP, stack Vitest) | — | 225 s → 4 (one job only, cold cache) · 181 s → 4 (split, `isolate: false`, mail-less fixture, ghcr.io) · 178 s → 3 (cooldown) · 165 and 172 s → 3 (two files at a time, `nice`) · **159 s → 3** (three files at a time) |
| `tokens` (only on token or template changes) | in `statics` | 21–26 s → 1 |
| **Pull request push, web or database** | **6** | **3** |
| Pull request push, tokens or template only | 2 | 1 |
| Merge to `main` | 1 (`statics`) | 1 (`release-please`), +1 if the lockfile changed |
| Release | — | 2 (release-please and deploy; Libellus' took 20 s and 34 s), 11 with the `flows` job (above) |
| Rollback (`migrations` off) | — | 1 (a retry with `migrations` on adds the flows: 10) |

In the 159 s run the stack was up after 98 s (most of it pulling images; storage-api always comes last),
pgTAP took 7 s and the stack Vitest 33 s; the build side (install, `nuxt generate`, unit tests) was done
20 s before the stack. The pulls vary (66–81 s in these runs), so the margin to 180 s is 8–20 s: if `check`
starts landing over it, look at the timestamps of the start log first.

**Per month**, as a scenario of 60 pull request pushes, 55 merges, 8 releases and the ping:
before 60 × 6 + 55 × 1 + 10 = **425**; after 60 × 3 + 55 × 1 + 8 × 2 + 10 = **261**. Per merged pull
request (1.1 pushes each) that is about 7.6 → 4.3 minutes; at the pace of 6–7 October (about ten merged
pull requests a day) roughly 2,300 → 1,300 minutes a month.

If the month runs short, what saves most is fewer pushes per pull request (a draft pull request runs CI
too: push when it is ready), then fewer, larger pull requests.
