# Web app — rules for agents

Nuxt 4 SPA (`ssr: false`), Vue 3 `<script setup>`, TypeScript, Tailwind v4, Pinia. This app is the
reference for every platform (SPEC.md §2): what it does is what a native port will copy, so keep its
behavior explicit and its layers clean.

## Commands (from `web/`)
- `pnpm dev` — needs `.env` (copy `.env.example`) and `supabase start` in the repo root.
- `pnpm test` — Vitest against the local stack: the data layer, and the stores and route guard with a Nuxt stand-in
  (`tests/support/nuxt.ts`). No mocks of the database. Two Vitest projects (`vitest.config.ts`): `pnpm test:unit`
  runs the files that import no stack fixture (milliseconds, no stack needed), `pnpm test:stack` the rest. A third,
  `components` (`tests/components/`, Vue Test Utils in happy-dom; `tests/components/setup.ts` stands in for Nuxt's auto-imports and the base's
  `Ui*` parts), mounts props-only components and runs with `pnpm test:unit`.
  A test that moves the host (`accounts.is_host`, one account at a time) goes through `withHost`
  (`tests/support/stack.ts`): a Postgres advisory lock keeps the files that do out of each other's way, and
  the previous host comes back afterwards (issue #99). The pinned announcement (`feed_posts_one_pin`,
  one row for the whole stack) goes through `withPin` the same way: the files that pin wait for each
  other, so what `feed_pinned()` answers says what the test means.
- `pnpm e2e` — Playwright, iPhone viewport, WebKit: the critical journeys only (18 flows and one local-only Chromium flow, about a minute; first
  `pnpm exec playwright install webkit chromium` — Chromium only for the `voice-record` project, which records a voice message with a
  fake microphone; CI installs WebKit alone and leaves that project out). Runs in CI only on a release (docs/CI.md).
- `pnpm guide` — the install guide's screenshots (`scripts/guide.spec.ts`, docs/guide/README.md). A script, not a test.
- `pnpm build` — `nuxt generate` to `.output/public`.
- No full typecheck runs (`nuxi typecheck`) unless asked.
- `pnpm schema:snapshot` — regenerates `supabase/schema-snapshot/` from the running local stack.

## Database (`supabase/`)
- The current definition of a function, policy, trigger, table or grant is in `supabase/schema-snapshot/` (generated,
  read-only, one file per object; its README has the layout), not in the newest migration that touched it. Read it
  there; change it with a new migration, never by editing the snapshot.
- After a migration: `supabase db reset` (or `start`), then `pnpm schema:snapshot`, and commit the result with the
  migration. The PR check fails on a stale snapshot (`git diff --exit-code supabase/schema-snapshot`).
- An applied migration is never edited: a new migration carries the change. `check` fails when a pull request modifies or
  deletes a file under `supabase/migrations/` (only additions pass); `supabase db push` will not re-read a file it
  already recorded, so an edit after the deploy silently reaches the local stack alone.
- A release compares production with the snapshot (grants, functions, policies, cron) and warns on drift (docs/CI.md).

## Architecture
- Page → Pinia store → repository in `app/data/` → `useBackend()`.
- Pages and components render state and forward actions. No Supabase calls in them.
- `app/data/` is framework-free TypeScript (no Nuxt auto-imports), so Vitest drives it in plain Node.
- Authorization lives in the database (RLS), never in the client.
- **The chat layer, `@fabkho/chat`** (node_modules/@fabkho/chat, github.com/fabkho/chat; docs/plans/groups.md, „Port to BetterReads“;
  `chat.config.ts`, extended after the base in `nuxt.config.ts`): the chat's client logic, framework-free TypeScript behind an adapter
  (`app/types/adapter.ts`, filled by `data/groups.ts` and `data/buddyReads.ts`): the send queue, the thread, a buddy read's chapters and
  veil, the live channel's mechanics, the picked photo's pipeline, the KLIPY client and the chat's error codes. **Read its README first**
  (`node_modules/@fabkho/chat/README.md`): it holds the layer's rules (it never imports the app, no words of this app's domain, the live
  channel takes the client as an injected `RealtimeLike`, …), its contract and its guard test, which runs in the package, not here.
  The package's code and tests are not edited here (`node_modules` is read-only): a change to it is a PR to fabkho/chat, tried in this
  app first with `CHAT_LAYER=/path/to/fabkho-chat pnpm dev` (a local checkout; `pnpm test` follows it too), then released as a tag and
  bumped here (`package.json` pins the tag, never a branch). The app reaches it as `#layers/chat/app/…`; `app/data/*.ts` import its
  types and, where they wrap it, its values (`data/klipy.ts`, `data/photo.ts`, `data/realtime.ts`, `data/saveQueue.ts`,
  `data/queueOwnership.ts`: the app's words, topics and wiring stay in the wrapper); the Pinia stores stay in the app and call its rules.
  What stays here: the call's invitation state (`components/feed/inviteState.ts`), the sentence for every error code
  (`data/chat.ts`), and the old paths and the `trappist.tabId` key of the queue (`tests/chat-layer-*.test.ts` hold those three).
  Playwright's loader reaches neither the Nuxt alias nor a `.ts` file in node_modules, so a spec does not import the layer:
  `e2e/support/metadata.ts` is the specs' copy of `hasMetadata` (`tests/e2e-metadata.test.ts` keeps it equal to the layer's).
  The layer holds rules, not components: a generic component goes to the base (D25).
- **Every read costs the shared database** (r10, still on the Free plan: about forty members at once saturated its CPU). The tab
  bar remounts after every chat and post, and a return to the foreground fires the live channel's `resync`, the
  page's `visibilitychange` and `focus` at once: a read hung on any of these must share one read and skip what is
  still fresh (`app/utils/readGate.ts`), and expensive reads (anything that compares her with every member) get a
  freshness window. `web/scripts/rpc-load.spec.ts` counts the requests per member per screen; run it before and after
  a change to the stores or the shell.
- **Storage images are cached by the service worker** (`app/utils/storageCache.ts`, wired in `nuxt.config.ts`).
  Why: on 2026-10-14, on the Free plan's 5 GB, 7.0 GB of cached egress showed for 20–40 members, because a private picture
  was downloaded again on every look (the signed URL changes on each call). The group picture (`chat-group-photos`, private; `{conversation}/photo-<ms>.jpg` and its 256 px face, signed in one `createSignedUrls` call per list) rides the private rule. Avatars: the face is a 256 px copy
  (`avatar-<ms>-256.jpg`, cut on the owner's phone; `web/scripts/backfill-avatar-faces.mjs` is the owner's one-off for the old photos),
  a missing face is remembered per session (`avatarFace.ts`), and the photo's name is its version, so the cache never
  serves a stale one. A new bucket or a new kind of picture path belongs in
  its rules, and a private one needs the signature stripped from the cache key — a signed URL is minted anew on
  every call, so without that rule every look downloads the picture again. Two things to know when you touch it:
  a Workbox pattern for a cross-origin request must match the URL from its first character, and a plugin
  function is copied into the worker by its source (no TypeScript, nothing from outside itself).

- **Sentry is off without a DSN** (`NUXT_PUBLIC_SENTRY_DSN`, README „Sentry“): `plugins/sentry.client.ts` imports the SDK lazily
  (`utils/sentryInit.ts`, own chunk `sentry-<hash>.js`, kept out of the service worker's precache and the page's prefetch in
  `nuxt.config.ts`). Everything that leaves the phone goes through `utils/sentryScrub.ts` (tests/sentry.test.ts); a new field
  in an event, a new integration or a `dataCollection` switch needs a look at what it carries (no member data, no text she wrote).

- **Edge Function calls are invocations on a Free quota** (500 k a month). The audit of 2026-10-14 counted ~14 k
  invocations a day, mostly one per cover or poster of a list; the batch calls (`{covers: [...]}`, `{posters: [...]}`
  in `books` and `screens`) take a list in one call, which the audit put at about −54 % (not yet measured on production).
  Deploy the functions before the web release: a new app asks the batch call, an old function answers it as a search and
  the app falls back to the GETs, so nothing breaks but nothing is saved either. The isolate is new for nearly every request, so a cache inside a function never hits. Collect the asks of one moment into one
  call (`app/data/previewImages.ts` does it for the search lists' covers and posters), keep results on the
  device, never call a function on a mount, and give a function's CORS answer `Access-Control-Max-Age`.

## UI
- Mobile only: floating tab bar, bottom sheets, 44px touch targets, `env(safe-area-inset-*)`.
  No desktop layouts.
- **Mobile first: VoiceOver, touch and gestures before desktop/keyboard** (every swipe, drag and long press has a single-tap alternative; text at 200 % reflows).
- **Use the base.** Shared UI is `@fabkho/ui` (Libellus' design system as a Nuxt layer, shared with
  BetterReads; a tagged git dependency in `node_modules/@fabkho/ui`, extended in `nuxt.config.ts` through
  `ui.config.ts`): the `Ui*` components, composables and utilities: `UiButton`, `UiRow`/`UiRowGroup`,
  `UiField`, `UiSheet`, `UiConfirm`, `UiEmptyState`, `UiIcon`, … Read its README first
  (`node_modules/@fabkho/ui/README.md`, github.com/fabkho/ui): the base imports nothing from the app,
  reads tokens only as CSS variables, and every change against Libellus is listed there. Before writing a
  component, look for the `Ui*` one; a new part goes in the base only if another app could use it
  unchanged, otherwise in `app/components/<area>/`. Dialogs are `UiSheet` / `UiConfirm` (the system Back and
  the keyboard are handled); the member sheet (vaul) is the one exception. No new Reka or vaul usage.
  The base's code and tests are not edited here (`node_modules` is read-only): a change to it is a PR to
  fabkho/ui, tried in this app first with `UI_LAYER=/path/to/fabkho-ui pnpm dev` (a local checkout, no
  `pnpm link`; `pnpm test` follows it too), then released as a tag and bumped here (`package.json` pins
  the tag, never a branch). `tests/ui-base.test.ts` runs the base's contract against this app's tokens and
  pins the overrides: the app replaces no base file (allow-list `[]`; Nuxt gives an app file priority over a base file of the same name, so a copy
  of `UiCover`, a composable or a util with a base name fails it). The base reaches app code as `#layers/ui` (e.g. `#layers/ui/app/utils/motion`).
- **Portable by default** (the base's README, Rules, `node_modules/@fabkho/ui/README.md`): a component that could
  ever be generic is built so that it moves to the base by copying the file. It applies to every new and touched component.
- **Tokens only.** Colours, spacing, radii, shadows, type: Tailwind utilities from the generated
  theme (`bg-surface`, `px-md`, `rounded-pill`, `text-caption`, `shadow-float`). Never hex values,
  arbitrary pixels or raw `rgb()` in components. Tokens come from `design/tokens.json`
  (`node design/build.mjs`, `--check` in CI); never edit `tokens.generated.css`. A missing value
  becomes a token. The earlier system's names (`surface-low`, `outline`, `on-accent`, …) are gone: new code uses
  the roles in docs/DESIGN.md, and the handful of legacy tokens still standing are read by the parked iOS type
  scale and the GIF sheet only (docs/parity.md, "Leftovers for polish").
- **Two themes** (Blau, the default, and Papier) on `html[data-theme]` (`utils/theme.ts`); only
  colours differ. Never style per theme in a component.
- **Motion tokens** (docs/MOTION.md): only `--duration-*`, `ease-*` / `--ease-*` and the named
  exceptions in `--expressive-*`; never a `cubic-bezier()`, a raw `ease-in/out` or a millisecond in
  a component (`tests/motion.test.ts` checks). Script motion reads them with `durationToken` /
  `easingToken` (`parseDuration`: the built CSS writes `.25s`).
- A package the app imports from `node_modules` goes into `vite.optimizeDeps.include`
  (`nuxt.config.ts`; `tests/vite-deps.test.ts` checks): a dependency Vite finds late re-optimises
  mid-run and breaks a page that is loading.
- Every interactive element gets `data-testid="<screen>.<element>"`. A `Ui*` component names its
  own (`<testid>.cancel`, `.confirm`, `.action`).
- Copy is German, "du" form, in one module per area (`app/copy/`). The tab is called "Friends"; the
  files, store and test ids that still say `inbox` stay as they are.
- **A control with a face on it is named by its content, not by `aria-label`.** An avatar's initials are visible
  text, and a label that does not contain them fails WCAG 2.5.3 (axe `label-content-name-mismatch`): put the name
  in a visually hidden `<span class="sr-only">` inside the button (`MemberAvatar` is `aria-hidden`), and give a
  button that also shows her name a hidden ", Profil öffnen" after it. A hidden box of something scrolled out of
  sight needs a positioned parent (`relative`), or it widens the page. Every page has one `h1` (a visible title,
  else `sr-only`) and its content inside `main`.

- **Dev a11y and hints are on** (`nuxt.config.ts`, `$development`: `@nuxt/a11y` with `logIssues`, `@nuxt/hints`).
  They run in `nuxt dev` only: nothing reaches the production bundle (check: no `axe-core` in `.output/public`), and
  they are off in the e2e run (`TRAPPIST_E2E`). When you touch UI, check the browser console and the Nuxt DevTools
  for a11y and hints output before you report the screen done.

## Definition of done for a screen
1. Works against the local stack on a phone viewport.
2. Behavior covered where it lives: a rule or a query in `tests/` (Vitest against the local stack), a store or
   the route guard in `tests/` with `tests/support/nuxt.ts`, a database rule in pgTAP (`supabase/tests/`). Look at
   what is already there before writing a new case.
3. **E2E only when really necessary** (owner rule, 2026-10-14; never bloat CI with e2e): a Playwright flow
   in `e2e/` only for a member-visible flow that no cheaper test (Vitest, pgTAP) can guard; prefer extending
   an existing flow over a new spec file. A critical journey is something a member does across screens and the
   backend that would silently break otherwise (sign-up, a message arriving, a request accepted, a ban). Not for
   animation, physics, pixel layout, copy, a permutation of a pure decision (that is a unit test) or a refusal
   (that is a rule). A new screen usually joins an existing flow instead of getting its own.
4. Entry in `docs/parity.md`: states, actions, edge cases, exact error copy, IDs.

### E2E policy
- **The rule:** an e2e only for a member-visible flow no cheaper test (Vitest, pgTAP) can guard; prefer extending
  an existing flow over a new spec file. Every e2e minute is paid on each release, and a flaky flow holds a release.
  Before adding one, name in the commit message which Vitest or pgTAP test could not guard it. The inventory and
  the proposed diet are in `docs/plans/ci-cost.md`.
- `pnpm e2e` is the suite (18 WebKit flows and one local-only Chromium flow after the diet of `docs/plans/ci-cost.md`, 55 s wall with the default workers on 2026-10-14; it was 66 flows, 2.6 minutes) on WebKit with an iPhone viewport; the
  flows run against `nuxt dev` on a port of their own (`E2E_PORT`, default 4317) and the shared local
  stack. **Playwright runs in CI only on a release** (docs/CI.md); you run it before a pull request that touches a
  journey, and never start the CI `flows` job yourself.
- **One run at a time on the stack.** Global setup takes a Postgres advisory lock
  (`e2e/support/run-lock.ts`, key `test:e2e_run`) and holds it until the sweep at the end of the run.
  A second `pnpm e2e` therefore prints „Warte auf einen anderen e2e-Lauf auf dem geteilten Stack …"
  once and the waiting time every 30 s, starts when the first is done, and gives up after 15 min with
  a clear error; the lock dies with its connection, so a killed run never blocks the ones after it.
  `E2E_NO_LOCK=1` skips it where the stack is nobody else's (a lone checkout, CI). `pnpm guide` shares
  that global setup and waits the same way.
- `TEST_DOMAIN` only keeps the *fixtures* apart (swept before and after), never the stack's shared
  state: the seeded dev account (`dev@trappist.local`) that the map flow signs in, the one
  host (Nina, whom the Orga flows sign in) and GoTrue's rate limits. **A run without `TEST_DOMAIN` uses its checkout's own
  domain** (`c-<six hex>.test`, a short hash of the checkout's path, `tests/support/stack.ts`), so two
  checkouts on the shared stack never sweep each other's members — neither `pnpm e2e` nor `pnpm test`
  (issue #107). `TEST_DOMAIN=mine.test pnpm e2e` names one explicitly; two runs on one domain still
  delete each other's members, so give a second run of the *same* checkout a domain of its own.
- Tests do not `supabase stop/start` or reset the stack, and never change the seed beyond what a
  flow puts back.

`e2e/` stays small on purpose (it is the part that costs minutes on every change): before adding a flow, check
whether one of the existing ones can take one more step. A flow has one `test()` per journey; several
assertions in one run are cheaper than several runs.
