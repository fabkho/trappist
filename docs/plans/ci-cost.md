# CI cost audit, e2e diet and CI for a private repository

Status: **the e2e diet (§2) is applied** (2026-10-14, owner approved every verdict); the rest (§4 to §7B/C) is still a proposal. The e2e rule is §1. Written 2026-10-14 (task r10-ci-audit). Data: `gh api`
and `gh run view --log`, read-only, no Actions run started; flows timed with a local `pnpm e2e`.

## 0. Findings in short

1. **The repo is public today** (`gh repo view`: `isPrivate: false`). Standard GitHub-hosted minutes are free and
   unlimited for a public repo, so the budget only binds once it goes private. Everything below is the private case.
2. Billed in the 17 days the API still returns (28 Sep → 14 Oct 2026): **1,113 minutes, all Linux, no macOS**.
   Last 7 days: 606 → **about 2,600 a month**; 12–14 Oct alone ran at 150 a day (about 4,500 a month).
3. **Half the minutes are the PR `check` job** (50 %), **a fifth the Playwright `flows` job** (22 %). The rest is
   release bookkeeping and legacy jobs that no longer exist.
4. **Flows are the flaky part: 9 of 26 release gates failed** (35 %), each failed gate costs about 9 billed minutes
   and a re-run another 9. the repeat offenders are in 3 files (`sheet.spec.ts`, `edit-optimistic.spec.ts`,
   `orga-content.spec.ts`).
5. The suite grew back: **66 flows in 26 spec files** (docs said 47), 437 s of test time, 2.6 min wall locally.
   About 40 of the 66 guard something Vitest or pgTAP already guards, or guard pixel layout and physics, which
   `web/AGENTS.md` already says not to put in e2e.
6. Recommendation (§6): **(a) trimmed GitHub-hosted + the e2e diet now**, with **(b) the Mac runner prepared as a
   one-variable switch** for the flows job if the pace stays above the allowance. Not (c), not (d) alone.

## 1. The rule, and where it is written

> An e2e only for a member-visible flow no cheaper test (Vitest, pgTAP) can guard; prefer extending an existing
> flow over a new spec file. Never bloat CI with e2e.

Changed (committed):

| File | What |
| --- | --- |
| `AGENTS.md` (new, root) + `CLAUDE.md` (`@AGENTS.md`) | the rule, read by every agent at the repo root; "never start an Actions run unasked" |
| `web/AGENTS.md` | "Definition of done" step 3 and "E2E policy" (the rule, name in the commit which cheaper test could not guard it); stale numbers (55 flows, "Playwright is not in CI") corrected |
| `docs/CI.md` | the rule above the "what runs when" table |

Outside the repo, edited because task briefs come from there: `~/orca/specs/trappist/common-r2.md` (the common
ground block every worker brief includes; one sentence added to the e2e line). New briefs should copy it.

## 2. E2E inventory (66 flows, `web/e2e/`, local run 2026-10-14, 66/66 green, 155 s wall)

Seconds = test time on an 18-core laptop with parallel workers; the release runner's two cores take 40 % longer.
"Release flakes" counts, in the 17 release runs of 8–14 Oct whose logs I read, failed gates (F) and flows that only
passed on the retry (f).

Classes: **keep**, **merge** (into a named flow: one sign-up and page load fewer, same assertions), **replace**
(Vitest/pgTAP already guards it, name given; drop the flow), **delete** (layout, animation or physics: not an e2e
by the repo's own policy). The numbers in brackets are the gain if applied.

| Spec · flow | s | Guards | Release flakes | Class · reason |
| --- | ---: | --- | --- | --- |
| auth · new address signs up with an invite code | 6.0 | sign-up, mailed code, session | – | **keep**: the front door; mail path is real |
| auth · member signs in on a new phone | 4.1 | sign-in by code | – | **merge** into the sign-up flow (sign out, sign in again) |
| auth · mistyped code refused | 2.9 | error copy | – | **replace**: `sign-in.test.ts` (mistyped code, resend limit) |
| wizard · walks every step, profile complete | 11.9 | wizard writes the profile | f1, F1 | **keep**: the core onboarding journey |
| wizard · every step but „Über dich" skippable, resumes | 7.4 | wizard skip/resume | – | **merge** into the walk (skip two steps, resume) |
| wizard-optimistic · offline during steps 2–4 | 6.0 | queued writes arrive after reconnect | – | **merge** into the walk (go offline for steps 2–4); queue rules are `save-queue.test.ts` |
| invite-weekends · weekend from the code is no choice, on her profile | 5.1 | invite → profile | – | **merge** into the walk (sign up with a weekend code) |
| invite-weekends · Orga adds/removes weekend on a member, Protokoll | 2.2 | admin RPC + log | – | **replace**: `invite_weekends_test.sql`, `orga_test.sql`, `admin-connections` pgTAP |
| shell · unfinished profile → wizard, tabs locked | 4.9 | route guard | – | **replace**: `route-guard.test.ts` |
| shell · finished profile → Karte, tabs, sign out | 4.5 | app shell smoke | – | **keep** (the one smoke); absorbs the legal-pages-offline step from settings |
| edit-optimistic · Speichern slow or offline reaches the DB | **39.6** | optimistic profile save | F2, f2 | **keep, slim**: offline save + reconnect only; the 2 s slow-write and redirect steps are `save-queue.test.ts`/`profile-edit.test.ts` (−25 s, the most flaky flow) |
| book-search · same search in Lieblingsbücher and SuB | 15.8 | book search wiring, stubbed function | F1 | **merge** into edit-optimistic (one member, same screen); stream is `book-search-stream.test.ts` |
| palette-keyboard · 3 flows (palette on keyboard, tab bar back) | 5.5 | iOS keyboard panning | – | **merge** the three into one (`palette`) with palette-scroll; layout, so a candidate to **delete** if the owner trusts the by-hand check (`docs/parity.md`) |
| palette-scroll · 2 flows | 3.7 | same | – | see above |
| map · loads, faces labelled | 1.7 | map data | – | **merge** into one map flow with the next three |
| map · face opens her sheet, request goes out | 3.0 | map → sheet → connect | – | **keep** (the map's journey), now with sheet.spec's survivors |
| map · narrows to one weekend, keeps across tabs and reload | 2.3 | filter + persistence | – | **merge**; persistence is `map-store.test.ts` |
| map · Friends and back keeps map and zoom | 1.4 | state | – | **replace**: `map-store.test.ts` |
| map · weekend chips scroll sideways | 1.3 | pixel layout | – | **delete**: layout |
| sheet · finger takes the sheet up/down/away, back closes | 17.1 | drag detents | F2 | **delete** (physics, "not for physics" in AGENTS): `sheet-drag.test.ts` covers the maths; heaviest and flakiest |
| sheet · finger in content scrolls then takes the sheet | 16.5 | drag + scroll | – | **delete** (same) |
| sheet · finger in a text sheet scrolls, then takes it away | 14.7 | drag + scroll | F2 | **delete** (same) |
| sheet · photo opens large from the sheet | 14.1 | viewer | – | **delete**: UI only; the book viewer opens in `book-sheet` |
| sheet · opens from `?mitglied=`, tiles, never a phone number | 12.0 | deep link, phone privacy | F1 | **replace**: `phones_test.sql`, `members.test.ts`; keep the deep link as one step of the map flow |
| sheet · Annehmen on a request → Nachricht | 12.4 | accept request | – | **merge** into inbox accept (identical journey, duplicate) |
| sheet · Verbinden → Angefragt → Behalten → withdrawn | 2.6 | connect/withdraw | – | **merge** into the map flow (it is the request step) |
| book-sheet · book on a member sheet opens the viewer | 5.6 | cross-screen link | – | **merge** into the map flow |
| sheet-flush · UiSheet and member sheet flush at the bottom (WebKit + Android) | 4.0 + 4.8 | pixel layout | – | **delete** (layout; `pixel layout` is excluded by policy); the Android project (local only) goes with it |
| inbox · accept → conversation, opens the chat | 6.2 | request → chat | F1 | **keep**; takes decline and withdraw as steps |
| inbox · decline removes request, asker sees „Angefragt" | 7.9 | decline | – | **merge** into accept; rule is `connection-rules.test.ts`, `connections_test.sql` |
| inbox · withdraw asks first, takes back for both | 4.1 | withdraw | – | **merge** into accept (same) |
| inbox · calm empty state with a way to map | 5.7 | empty state copy | – | **delete**: copy; `inbox-store.test.ts` |
| chat · Ida writes, Berit sees it live, read receipt | 9.6 | realtime chat | – | **keep**: the one thing no unit test sees (two clients, realtime) |
| chat · double tap puts a ❤️ | 5.4 | reactions | – | **merge** into the live flow; `message_reactions_test.sql` owns the rule |
| chat · first time: number, question, card on both sides | 5.0 | first-contact flow | – | **keep** |
| chat · lost answer, failing server: failed, retry, one message | 4.7 | retry | – | **merge** with the next into one "bad network" flow |
| chat · offline: banner, queued message, goes out | 4.1 | offline queue | – | see above (rules: `chat-rules.test.ts`, `save-queue.test.ts`) |
| chat-media · photo and GIF arrive both sides, inbox names it | 10.8 | storage + klipy stub | – | **keep**: storage + realtime across clients |
| chat-voice · voice message arrives, plays, ❤️, inbox | 11.5 | voice playback | – | **keep** |
| chat-voice · undecodable WebM has no play button | 1.3 | capability check | – | **merge** into the voice flow |
| chat-voice-record (Chromium, local only, 2 flows) | 15.0 | microphone | – | **keep local only** (not in CI already); merge its two |
| feed · friends-only post reaches her friend, Orga pins | 16.2 | feed visibility and pin | – | **replace**: `feed_test.sql` (RLS visibility), `feed.test.ts`, `feed-store.test.ts`; check the pin has a store test first |
| hidden · admin hides a profile, members no longer find him | 10.8 | hidden rule | – | **replace**: `hidden_admin_test.sql`, `hidden.test.ts` |
| safety · report from the chat → "Auch blockieren?" | 3.3 | report UI | – | **merge** the three into one safety flow (block, list, release, report); rules `blocks_test.sql`, `reports_test.sql`, `safety.test.ts` |
| safety · block from the chat | 3.1 | block | – | see above |
| safety · list of blocked members, Freigeben asks first | 2.7 | unblock | – | see above |
| settings · new version: sheet waits for the cursor | 10.4 | update prompt timing | – | **replace**: `app-update.test.ts`, `idle.test.ts` |
| settings · switches start on, change at once | 3.2 | notification prefs | – | **replace**: `settings-store.test.ts`, `notification_prefs_test.sql` |
| settings · legal pages open, also offline | 3.0 | PWA cache offline | – | **merge** into shell smoke |
| settings · export downloads her data as JSON | 1.3 | export | – | **replace**: `data_export_test.sql`, `privacy.test.ts` |
| settings · delete account: gone, anonymised, address free | 3.9 | destructive journey | – | **keep**: irreversible and cross-user; pgTAP covers the rows, not the UI path |
| push · off → asked once → on, off again | 1.3 | push opt-in | – | **replace**: `push-prompt.test.ts`, `push.test.ts`, `push_test.sql` |
| host · host's wizard without a weekend | 7.0 | host profile | – | **replace**: `host_weekends_test.sql`, `profile_completion_test.sql`; **removes the serial `host` project** that must not meet the Orga flows |
| orga-core · three tabs, /orga leads to Karte | 1.8 | guard | – | **replace**: `route-guard.test.ts` |
| orga-core · admin without a profile opens Übersicht | 1.4 | guard | – | **replace**: `route-guard.test.ts` |
| orga-core · a ban: locked, blocked, refused in German, lifted | 6.8 | ban across Auth and app | – | **keep**: auth lock + UI refusal; takes Protokoll as its last step |
| orga-core · Protokoll lists ban/unban/resolved report | 1.0 | log | – | **merge** into the ban flow |
| orga-core · a report: never the chat, „Erledigt" records who | 3.4 | moderation | – | **merge** into the ban flow; `reports_test.sql` |
| orga-core · Profil-Auswahl: new genre reaches Profil bearbeiten | 8.0 | options admin | – | **replace**: `options.test.ts`, `profile_options_test.sql` |
| orga-content · Wochenenden: create (end before start refused), edit, retire, restore | 12.1 | weekend admin | f3 | **keep, slim**: create, retire only; the refusals are `weekends_test.sql`, `admin_delete_weekend_test.sql` (flaked in 3 releases) |
| orga-content · Einladungen: code, QR, share/copy, revoke, signup refused | 4.5 | invites end to end | – | **keep**: QR encodes the link, revoked code refuses sign-up: crosses Orga, DB and sign-up |
| orga-content · Geburtstage: today/week/month | 3.9 | list views | – | **replace**: `orga-connection-views.test.ts`; pure date logic |
| orga-content · invite link prefills signup step | 3.8 | prefill | – | **merge** into the sign-up flow |

### Result of the proposal

**Applied.** 17 WebKit flows in 14 spec files and one local-only Chromium flow (`chat-voice-record`), measured 2026-10-14 on the 18-core laptop with a busy shared stack: 33–37 s wall, about 190 s summed (66 flows, 155 s wall and 437 s summed before). The estimate below said about 16; the chat stayed three journeys (live, first contact, bad network) and the Orga content two (Wochenenden, Einladungen). The `host`, `android` and `dev-account-*` projects are gone: `flows` and `voice-record` are all that is left. Where each removed flow went is in the commit messages (which Vitest or pgTAP file guards it; two cases were missing and were added first: an admin in `tests/route-guard.test.ts`, and a weekend that ends before it starts in `tests/admin.test.ts`).

| | Now | After |
| --- | ---: | ---: |
| flows (CI/WebKit; +2 Chromium local) | 63 (+3) | **about 16** (+1) |
| spec files | 26 | about 14 |
| test time (laptop, summed) | 437 s | about 150 s (estimate: the kept and merged flows' time minus one sign-up and page load per merge) |
| local wall, parallel | 155 s | about 60 s |
| `flows` job on the runner | 8.3 min median, 9 billed | about 4 min, **5 billed** (estimate; setup and WebKit install ≈ 2) |
| serial projects (`dev-account-map`, `dev-account-sheet`, `host`) | 3 | 1 (the map flow) |

Merging is the work; deleting and replacing is cheap. The kept set (16): sign-up (+ sign-in, invite prefill), wizard
walk (+ skip/resume, offline steps, invite weekend), profile save offline (+ book search), map → sheet → request
(+ book viewer, deep link, weekend filter), inbox request lifecycle, chat live (+ reaction), first contact, bad
network, media, voice, safety, shell smoke (+ legal offline), account deletion, Orga ban (+ report, Protokoll), Orga
Einladungen, Orga Wochenenden; plus the local-only voice recording.

To remove the remaining release risk, tag the kept flows `@gate` and let the release run only those
(`pnpm e2e --grep @gate`); everything else stays one local command away. That is a follow-up, not needed with 16.

## 3. Where the minutes go (all runs 28 Sep → 14 Oct 2026, `attempt 1` only: re-runs of the same run are not counted, so this is a floor)

Billed = each job's duration rounded up to a whole minute, summed. `ubuntu-24.04` only: **no macOS job exists**.
Job names changed during the period (the same checks were `backend`, `statics`, `what changed` before the
single `check` job; `docs/CI.md`, "Measured minutes").

| Workflow → job | Jobs | Billed min | Share | Median s |
| --- | ---: | ---: | ---: | ---: |
| CI → database rules + Vitest (`check` and its predecessor `backend`) | 162 | 543 | 49 % | 143–204 |
| Release → user flows (Playwright) | 26 | 222 | 20 % | 496 (max 660) |
| CI → legacy `statics` / build / tokens / what-changed (no longer exist) | 173 | 173 | 16 % | 5–35 |
| Release → release pull request and tag | 98 | 98 | 9 % | 15 |
| CI → flows run by hand (`workflow_dispatch`, 5 cancelled/failed ones included) | 5 | 24 | 2 % | 93 (max 696) |
| Tokens and mail template | 18 | 18 | 2 % | 17 |
| Release → deploy | 21 | 21 | 2 % | 44 |
| CI → pgTAP alone (early variant) | 3 | 9 | 1 % | 159 |
| Keep Supabase awake | 5 | 5 | <1 % | 5 |
| **Total** | **511** | **1,113** | | |

By week: 40: 303 · 41: 455 · 42 (two days so far): 355. By day (min): 7 Oct 149, 8 Oct 162, 12 Oct 157, 13 Oct 188.

Why 13 Oct was dear: releases ran on almost every merge (11 `flows` jobs that day, 4 failed gates), each a
9-minute job on top of the PR runs. **26 flows jobs in 17 days = 15 % of runs but 22 % of minutes**, and 9 of
them ended red (35 %).

### What the current usage costs on a private repository

| | Included (Linux min) | At 1,960 / month (the 17 days, scaled) | At 2,600 (last 7 days) | At 4,500 (12–14 Oct pace) |
| --- | ---: | ---: | ---: | ---: |
| GitHub Free (private) | 2,000 | 0 (just under) | 600 over = **$4.80** | 2,500 over = **$20** |
| GitHub Pro (the owner's pool per `docs/CI.md`) | 3,000 | 0 | 0 | 1,500 over = **$12** |

Over the allowance: Linux 2-core $0.008 a minute; **macOS runners ×10 against the allowance** (a macOS minute eats
10 of the 2,000 and bills $0.08), which is why nothing here uses them. With the owner's $0 spending limit, "over"
means CI stops, not a bill, which is how the budget ran out. Public repos: unlimited, $0.

## 4. Options, with numbers

Monthly minutes are estimates from §3 at the 2,600 pace (about 1,000 for `check`, 400 for flows, 400 for
release/tokens/other, the rest legacy overhead that has already gone with the single `check` job).

| | (a) GitHub-hosted, trimmed | (b) Self-hosted runner on the Mac | (c) Gates locally only | (d) Cloudflare Pages build |
| --- | --- | --- | --- | --- |
| What | the diet (§2) + fewer flows per release, no re-run of green jobs | `actions/runner` as a launchd service, `runs-on` switchable | `scripts/pre-release.sh`: build, Vitest, pgTAP, e2e; Actions only deploys | Pages builds `production` already; move more into it |
| Billed min / month | about 1,600–1,800 (flows 9 → 5 per release, fewer red gates) | **0** | about 100 (release-please + deploy) | about 2,500: Pages cannot run `supabase`, so `check`, flows and the migrations deploy stay |
| Fits Free 2,000 | yes at the average pace, not at peak | n/a | yes | no |
| Gate on every PR | yes | yes | **no**: trust the script | no change |
| Machine risk | none | **Mac asleep/off → jobs queue** (GitHub cancels a job that waits 24 h); a release waits | none | none |
| Security | fine | **private repo only**, never public (a PR from a fork would run code on the Mac); require approval for all outside contributors | fine | fine |
| Cost to you | nothing | CPU and disk while jobs run; a second Supabase stack beside the dev one | discipline: a forgotten gate ships red | nothing |
| Effort | small (the diet) | medium (a day, plus workflow edits) | small | not worth it |

Details that matter:

**(b)** installs from `github.com/actions/runner` and runs `./svc.sh install` (a LaunchAgent: it starts at login,
not at boot, so the Mac must be logged in; for a headless Mac use a LaunchDaemon). Sleep: `sudo pmset -c sleep 0
displaysleep 10` (or run `caffeinate -s` from the service) while on power. Docker: Colima as already used
(`colima start --cpu 4 --memory 6`), because `supabase start` needs a Docker socket; **ports clash**: the owner's own
trappist stack (54321–54324) and Libellus' stacks are up on this Mac now, so the CI job must start Supabase from
a copy of `supabase/config.toml` with `project_id = "trappist-ci"` and ports shifted (`sed` in the workflow), or the
runner and the dev stack kill each other. Playwright: WebKit on macOS arm64 (closer to Safari than Linux's,
so it can see different failures than today's gate); `playwright install webkit` needs no `--with-deps` and the
workflow's apt steps must be skipped. Pin with `runs-on: [self-hosted, macOS]`. GitHub has no automatic fallback: use a repository variable,
`runs-on: ${{ fromJSON(vars.CI_RUNNER || '["ubuntu-24.04"]') }}`, and flip it with
`gh variable set CI_RUNNER --body '["self-hosted","macOS"]'` (and back when the Mac is away). Unverified: I could not run
a workflow, so the edit needs one proving run (the owner has to allow it).

**(c)** is the cheapest and the riskiest: GitHub never learns that the gates passed. A middle way, still free of
minutes: the script writes a commit status (`gh api repos/fabkho/trappist/statuses/<sha> -f state=success -f
context=local-gates`), and the deploy job (1 minute) refuses to deploy a tag without it.

**(d)** Pages' build is already the live site and the PR previews, at no Actions cost. It cannot do the part that costs
(Supabase stack, pgTAP, Playwright) and `migrations` + edge functions need the Supabase CLI; the deploy job is
about 1 minute a release, so there is nothing to win. Other cheap levers that do work on (a): `release-please`
(98 minutes a month: it runs on every merge for 15 s, billed a minute) could run once a day by cron instead of
per push (−80 %); and cancel superseded runs (already done).

## 5. Why not simply (b) or (c)

Of the 1,113 minutes only about 220 are flows. The other 890 are the PR `check`, which no e2e diet touches. If the
repo goes private and the pace stays above 2,000, (a) alone needs the PR count to drop; only (b) or (c) take the cost
away for good. (b) works but ties every PR and every release to the Mac being awake, and needs a second Docker
stack on a machine that already runs three. So: diet first (certain, free, helps every option), measure one month
private, and build (b) as a switch only for what overflows.

## 6. Recommendation

**(a) the e2e diet and the trimmed GitHub-hosted CI now; (b) prepared as a switch, used for the `flows` job first.**

Expected: flows 9 → 5 billed minutes, red gates 35 % → near 0, about 1,600–1,800 min/month at the current pace, which
fits the 2,000 of Free (3,000 of Pro). If a month private still tops the allowance, flip the repository variable for
the heavy jobs and pay nothing.

## 7. Setup steps (superseded by §9: the owner chose the diet and the Mac, both done)

### A. Apply the diet (after the owner says which removals)

1. One worker (Sonnet, high) per area, each its own commit: `sheet` + `sheet-flush` + `map` + `book-sheet` into one map flow;
   `inbox` into one request lifecycle; `chat` into live / first contact / bad network; `safety` into one;
   `wizard` + `wizard-optimistic` + `invite-weekends` + `shell` + `auth` (sign-in, prefill) into walk/sign-up;
   `edit-optimistic` slimmed + `book-search`; `orga-core` + `orga-content` slimmed; `palette-*` into one.
2. For every "replace": before deleting the flow, check the named Vitest/pgTAP file really asserts what the flow did
   (feed pin, `?mitglied=` phone privacy, `weekends_test.sql` refusals); add the missing case there in the same commit.
3. Delete the `host` project and `android` project from `web/playwright.config.ts` when their specs go; update
   the numbers in `docs/CI.md`, `release.yml` ("the 47 Playwright flows"), `ci.yml`, `README`, `SPEC.md` §8 and
   `docs/parity.md` references to specs.
4. Prove locally: `pnpm e2e` green three times with distinct `TEST_DOMAIN`s (flake check), Vitest and pgTAP green.
5. Release job: `retries: 1` stays; after two weeks count flaky flows with the §3 queries and cut again.

### B. Stay GitHub-hosted, trimmed

1. `release-please` on a daily cron plus `workflow_dispatch` instead of every push (saves ~80 minutes); keep
   `release.yml` pushes for the release PR merge only.
2. Skip `flows` when the release changed only `docs/`, `deploy/`, `ios/` (the `paths-ignore` already skips pushes;
   check that a release commit of only those still runs the gate).
3. Never re-run a green job; never `gh workflow run` on a branch unasked (written into the root `AGENTS.md`).

### C. Mac runner as a switch (only if the pace needs it; owner confirms)

1. Repo settings, Actions → General: "Require approval for all outside collaborators"; repo must be private first. Check
   `gh repo view --json isPrivate`.
2. Mac: `brew install colima docker`; `colima start --cpu 4 --memory 6 --disk 60`; verify `docker ps`.
3. Runner: Settings → Actions → Runners → New self-hosted runner (macOS, arm64); follow the download and
   `./config.sh --url https://github.com/fabkho/trappist --token <token> --labels macOS,trappist --name mac-ci`
   (no sudo; a new directory `~/actions-runner`, ephemeral working dir).
4. `./svc.sh install && ./svc.sh start` (LaunchAgent). `sudo pmset -c sleep 0` (stay awake on power). Reboot test: log in and see it online.
5. Workflows: set `runs-on: ${{ fromJSON(vars.CI_RUNNER || '["ubuntu-24.04"]') }}` in `ci.yml` and `release.yml` (`flows` job
   only first); wrap apt/`--with-deps` and the `ghcr.io` registry steps in `if: runner.os == 'Linux'`; add a step that writes
   a CI copy of `supabase/config.toml` (`project_id = "trappist-ci"`, ports +100) and starts that stack, and stops it at the end
   (`if: always()`).
6. Flip: `gh variable set CI_RUNNER --body '["self-hosted","macOS"]'`, push a branch, watch one run in the background
   (an Actions run: needs the owner's go-ahead; it uses no hosted minutes). Back: `gh variable delete CI_RUNNER`.
7. Watch the first week: disk (`docker system df`, Playwright cache), a laptop closed during a release (job queues up to 24 h, then fails).

## 8. Open questions for the owner (answered: all of the diet, Mac first with GitHub as fallback, repo private)

1. Which removals/merges in §2 may I apply (all, or by class: delete / replace / merge)?
2. Which option: (a) alone, (a)+(b) switch, or (c)?
3. Does the repo go private soon? If it stays public, none of this is urgent and (b) must not be used.

## 9. Phase 2 (2026-10-14): what was done

- **E2E diet applied in full**: 66 → 17 WebKit flows (+1 local-only Chromium voice recording), 437 s → 184 s of test
  time, 155 s → about 50 s wall on a laptop. The removed tests, their replacements and reasons are in the pull request.
- **The repository is private.** Checked first: no GitHub Pages, no badges or raw URLs in the app and docs, no
  Dependabot, no forks, no webhooks; the `production` deploy key and secrets work unchanged; Cloudflare Pages
  (GitHub integration) kept building (its check is green on the pull requests after the switch); release-please unchanged.
- **Runner `trappist-mac`** (`~/actions-runner-trappist`, launchd agent, labels `self-hosted, macOS, ARM64, trappist-mac`),
  Docker is OrbStack. Each job's Supabase project is `trappist-ci` on ports 583xx, so the dev stacks are never touched.
  A check run takes 2 m 48 s on the Mac against about 3 min hosted; both are proven (`CI` run 38534250005, and
  38534882878 with the flows).
- **Choice of runner**: `runner.yml` reads a heartbeat the Mac writes every minute (no admin token in the repo; why:
  `docs/CI.md`, "Runners"); `CI_RUNNER` = `auto` | `github` | `self-hosted` overrides.
- **State on 2026-10-14**: `CI_RUNNER=self-hosted` because GitHub refuses hosted jobs ("recent account payments have
  failed or your spending limit needs to be increased"). With that value every job, including `release-please` and
  `deploy`, runs on the Mac. The `auto` picker and the hosted fallback are written and linted but **not proven**: they need
  one hosted minute. After the billing is fixed: stop the runner (`./svc.sh stop`), set `CI_RUNNER=auto`, start a short
  workflow (`gh workflow run tokens.yml`), expect `ubuntu-24.04` after 3 minutes without a heartbeat, then start it again.
  One runner serves one job at a time: a release's `flows` waits behind a pull request's `check`.

## 10. Re-judgment after the rebase (2026-10-14, branch `fabkho/r10-e2e-diet`)

The diet was re-applied on top of `main` after #216 (runner CI), #217 (asset guard), #218, #220/#227 (Feed F2 and
its revert), #222 (the member sheet under a finger) and #228 landed or opened. The set is **18 WebKit flows and one
local-only Chromium flow**, 19 tests in 55 s wall (66 flows, 2.6 min before). Two verdicts changed; the rest of §2
stands.

| Spec | Verdict | Why |
| --- | --- | --- |
| `sheet.spec.ts` | **kept as one trimmed flow** (was: merged/deleted) | #222 fixed the sheet trailing a finger in its content (up to 258 px in WebKit); the flow that guards it — a finger up on the content grows the sheet to large, and on the way the sheet's edge is within 1 px of the finger at every move with the footer standing still — has no cheaper guard: it is how the browser and the sheet's own transition behave during a real gesture, and there is no component-test runner (`vitest` runs `environment: 'node'`, no `@vue/test-utils`). The rest went: the drag on the grabber and the detents are `tests/sheet-drag.test.ts` (the round trip through the detents was also the file's flaky part: it failed one run of two while the trimmed flow is 2 of 2), the photo viewer is layout, and `?mitglied=`, Verbinden and Annehmen are steps in `map.spec.ts` and `inbox.spec.ts`. It signs the seeded dev account in by mail, as `map.spec.ts` does, so the two run in turn (`dev-account-sheet` after `dev-account-map`). |
| `feed.spec.ts` | **deleted** (as §2 proposed) | Checked the replacements exist: `supabase/tests/feed_test.sql` (who sees what in every combination), `tests/feed.test.ts`, `tests/feed-store.test.ts` (paging by keyset, reactions, the Orga's pin and the tab's dot, a blocked author leaving). Nothing in the flow is left unguarded, so it does not meet the rule. **When #228 (F2 comments) merges**, its added comment step goes with this file: `supabase/tests/feed_comments_test.sql` covers the thread, and the composer it reuses is the chat's (three `chat.spec.ts` flows). If the owner wants the Feed kept after all, it is one flow of about 16 s. |
| `palette-scroll.spec.ts`, `palette-keyboard.spec.ts` | merged into one `palette.spec.ts` | as §2, and what is left is the iOS keyboard panning that no rule can assert (`tests/ui-keyboard.test.ts` holds the numbers). |
| `book-sheet.spec.ts` | merged into `map.spec.ts` | the book viewer is the last step of the sheet the map flow already opens; the link's rules are `tests/book-links.test.ts`. |
| `sheet-flush.spec.ts` | deleted | pixel layout ("stands flush on the bottom"), which the policy excludes. |
