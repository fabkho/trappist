# Porting layout C into the app — handoff plan

The owner chose layout C ([decision.md](decision.md)). This plan hands the port to fresh workers.
It is written so a worker who never saw the design round can do each step without guessing what
the owner wants. **Read the whole file before starting any step.**

## 0. Ground rules for every step

### Where things are

- **The prototype** lives on the local branch `fabkho/bookretreats-design` (worktree
  `~/orca/workspaces/trappist/bookretreats-design`). It is **not merged and must not be deleted**:
  it is the reference. Read files with `git show fabkho/bookretreats-design:<path>` or open the
  worktree read-only. Never commit to it from a port worker.
  - Layout C: `web/app/design-variants/c/` — `ui/` (kit), `shell/`, `pages/`, `profile/`,
    `member/`, `chat/`, `settings/`, `auth/`, `kit/`, `theme/`.
  - Its CSS: `web/app/assets/css/variants/layout-c.css` (tokens hand-copied from Libellus, with
    Bookretreats' role names mapped onto them) and `layout-c-blau.css` (the Blau theme).
  - How the switch works: `web/app/design-variants/vite.ts` (`PAIRS`: original → C file). Each C
    file **forks the original's logic** (stores, actions, test ids) and changes the presentation.
    That is what makes the port mostly mechanical: take the C file's template and style, keep
    (and re-check against `main`) the original's script.
- **Reference images**: `docs/design-variants/layout-c.png`, `layout-c-<screen>.png`,
  `layout-sketches/c-profil.png` (profile option 4). The finished screen must look like these.
- **Libellus** (`~/code/libellus`) is the source of the design language: `docs/DESIGN.md`,
  `docs/MOTION.md`, `design/tokens.json`, `design/build.mjs`, `web/app/components/ui/`,
  `web/app/assets/css/main.css`, `web/app/utils/motion.ts`, `web/app/composables/`.
  **Read-only. Do not change Libellus.**
- Looking at screens: `node web/scripts/peek.mjs <dev|nina|anon> "<path>"` (on the prototype
  branch; copy it into the port branch) screenshots the running dev server as a seeded account
  with a fresh session, read-only (`PEEK_SCALE=2`, `PEEK_FULL=0`, `PEEK_TAP=<testid>`,
  `PEEK_EVAL=<js>`).
- Running the prototype for comparison: `cd web && source /tmp/design-env.sh &&
  NUXT_IGNORE_LOCK=1 pnpm dev --port 4430` in the prototype worktree, then `?layout=c`.

### Process

- Each step is **one branch and one PR**, stacked: step N branches off step N−1 (or `main` once
  merged). Branch names `fabkho/c-<n>-<slug>`.
- Conventional commits, full sentences, English. Copy in the UI stays German, „du“.
- **Shared local Supabase stack**: never `supabase db reset` / `stop`. Do not toggle settings,
  send messages or change data by hand while checking screens. The e2e suite's own sweep is fine.
  Never read or write `.env` files.
- No full typecheck unless asked; targeted checks only. `pnpm build` must pass on every step.
- **Definition of done per step**:
  1. `pnpm build` passes, `pnpm test` (Vitest) passes.
  2. The e2e flows of the touched screens are migrated and pass (`pnpm e2e --grep …`).
  3. Screens compared side by side with the reference shots at 390×844, light (Papier) and Blau.
  4. Screenshots of every touched screen sent to the owner **before** the PR is called done; his
     feedback is folded in. Talk to him in German.
  5. `docs/parity.md` updated for changed states / copy / ids.
- The owner's answers to the round's open questions are in decision.md („Answered after the
  round“). Anything new that needs his call: ask at the start of the step, not at the end.

### What the owner wants (collected in the design round — keep to it)

- Libellus' calm: paper surface, ink, one accent, hairlines instead of boxes, glass only for
  chrome that floats (tab bar, top buttons, composer, chips on the map), covers as objects with a
  shadow, the serif (Newsreader) for what people write and for book titles, Geist Mono for
  eyebrows / meta lines.
- **No gradients** in Bookretreats — no gradient cards, and Libellus' soft cover glow
  (`Ambient`) is off. That is a theme property: Libellus' themes keep the glow.
- **No counts where the content matters**: show *which* books and weekends, not how many.
  **Nothing said twice on one screen.**
- Settings and lists as iOS-style grouped containers (Libellus' `RowGroup`); long explanations as
  captions *under* a group, not inside rows.
- Shelves of covers for Top 3, SuB and Serien & Filme (posters).
- No avatar in a top header. Profil is a tab. Back always goes up to the parent route.
- Chat actions (Foto, GIF, Nummer teilen) float above the composer and never disappear.
- Avatars without a photo sit on a solid fill (they overlap covers).
- Anything that opens or closes (collapsibles, sheets, rows appearing) animates — Libellus'
  motion (step 3), never an instant jump.
- The theme switch Papier / Blau stays.

## 1. E2E triage (can start now, in parallel with step 2)

Playwright (`web/e2e`, 22 specs, ~153 tests, WebKit iPhone) is **not in CI** today
(`.github/workflows/ci.yml` L201); it costs local and agent time on every change, and the port
would have to migrate every test. Trim it to the journeys that only an end-to-end run can prove;
logic and database rules belong in Vitest (`web/tests`, against the local stack) and pgTAP.

Rule for keeping a test: *a member-visible journey across screens and the backend that would
silently break otherwise.* Rule for deleting: animation detail, physics, pixel layout, copy, a
permutation of a pure decision (→ unit test), an RLS / RPC rule (→ Vitest/pgTAP, often already
there — check `web/tests` and `supabase/tests` before writing one).

The cut (≈153 → ≈45), **approved by the owner**:

| Spec | Keep (merge where noted) | Move to Vitest / unit | Delete |
|---|---|---|---|
| auth (4) | sign-up with invite; sign-in on a new phone; wrong code refused | pending address survives relaunch (storage) | — |
| book-search (2) | Profil bearbeiten search incl. „nothing found still saves“ | — | wizard Top 3 (covered by wizard) |
| chat-media (2) | photo + GIF in one test | — | — |
| chat-tabs (2) | — | both (outbox queue across tabs) | — |
| chat (13) | realtime send/read; offline queue delivers; failed → tap to retry (merge slow server); phone card first time | unavailable conversation, refusal sentence, reload sends once | head opens sheet (sheet covers it), paging position, keyboard viewport, field growth |
| edit-optimistic (3) | optimistic save reaches DB (merge offline) | refused edit | — |
| guide (1) | — | — | not a test: move to a script `pnpm guide` outside the suite |
| hidden (5) | toggle hides from map and shows again | refused switch, member has no switch | the rest |
| host (2) | wizard without weekend, „at all weekends“ | — | sheet chips |
| inbox (10) | empty state; accept → chat; decline; withdraw | ordering / unread counts, live move-up | face opens sheet, tile taps, sheet-accept |
| invite-weekends (4) | sign-up with a weekend; Orga adds weekend + Protokoll | — | the rest |
| map (12) | loads with faces + attribution; weekend filter persists; face opens sheet + request goes out | obstacles / labels (`obstacles.ts`, `shelterGrid`), lonely, failed-load banner | cluster flight |
| more (4) | — | connected vs not sees Instagram/Goodreads (RLS) | wizard / edit permutations |
| orga-content (9) | Geburtstage + Gratulieren; Wochenenden create/edit/retire; Einladungen create + revoke; invite link prefills sign-up | trailing slash, birthday range, host label | attendee list |
| orga-core (8) | member has no Orga / admin lands; ban + Protokoll; report | search filters, host cannot be banned | — |
| push (14) | on / off for this device | every „when to ask“ permutation (pure function) | — |
| safety (11) | block from chat; report with conversation; unblock from list | refusals, reason required | the rest |
| settings (6) | switches persist; export; delete account; legal pages offline | refused switch | — |
| sheet (21) | opens from `?mitglied=` and closes; drag medium ↔ large ↔ closed (one test); Verbinden → Angefragt → zurückziehen; Annehmen → Nachricht | — | sparks, Reduce Motion, footer physics, the other permutations |
| shell (8) | incomplete profile → wizard, tabs locked, gate opens on completion; complete → Karte, sign out | — | the rest |
| wizard-optimistic (5) | offline mid-wizard, all arrives | refused write, reload keeps input, city search provider | — |
| wizard (4) | walk every step; resume after step 3 | minimums | empty step |

Also in this step: update `web/AGENTS.md` „Definition of done for a screen“ (a Playwright flow
only for a critical journey), measure the suite's wall time before / after, and consider adding
the trimmed suite to CI (the Supabase stack already starts in the `database rules` job).

## 2. Foundation: the shared UI layer, tokens, themes, fonts

**Goal:** the app runs on Libellus' design system through a Nuxt layer, with Papier and Blau.
Today's screens keep their structure but already wear C's colours and type (exactly what the
prototype shows for screens it did not rebuild).

### The layer (decision: build it here, don't touch Libellus)

**Compatibility with Libellus comes first.** Libellus moves onto this layer later and must need
few changes and not break. So: keep Libellus' component names, props, slots, emitted events,
CSS utility names and token names. Improvements are welcome where something is clearly better
(the owner's words), but **additive** — a new optional prop, a new token, a fixed bug — not a
renamed or reshaped API. Every deviation from Libellus goes into a „Changes against Libellus“
list in the layer's README, so the later migration is a checklist.

- Location: `web/layers/ui/` (Nuxt 4 picks up `~~/layers/*` automatically). Its own
  `nuxt.config.ts`, `components/`, `composables/`, `utils/`, `assets/css/`, `README.md`.
- Component names **`Ui*`, the same as Libellus** (`components/ui/` → `UiButton`, `UiRow`, …), so
  Libellus can later swap its own `ui/` for the layer with almost no renames.
- **Contract, written in the layer's README:**
  - The layer imports nothing from the app (no stores, no `~/copy`, no Supabase). Copy comes in
    through props and slots.
  - It reads design tokens only through CSS variables and Tailwind theme names. The app supplies
    the values (`tokens.generated.css`); the README lists every variable the layer needs.
  - No Reka / vaul inside the layer for now: port Libellus' own components (they have none).
- What goes in (from Libellus `web/app/components/ui/` via the prototype's `c/ui/`):
  - Base: `Button`, `RoundButton`, `TopBar`, `Row`, `RowGroup`, `Switch`, `SwitchRow`, `Field`,
    `TextArea`, `Segmented`, `Sheet`, `Confirm`, `Reveal`, `ListMotion`, `Avatar` (with photo —
    the prototype's addition; solid fill), `Icon`, `EmptyState` (illustration via slot),
    `Progress`, `Ambient`, `Skeleton`.
  - `Cover` in a generic form (image, or generated cloth from title / author; `kind: book | screen`).
  - Shell pieces as generic components: a floating glass `TabBar` (items via props / slot,
    badge dot, hide-on-scroll, tap-again scrolls to top) and the page frame (`bar-top`,
    `float-bottom`).
  - Composables / utils: `useModalLayer` (+ `useBackDismiss`), `useSwipeDown`,
    `useKeyboardViewport` / `useKeyboardInset`, `useHideOnScroll`, `useArrival`,
    `utils/motion.ts`, `utils/haptics.ts`; the `touch-active` plugin.
  - CSS: the utilities `glass`, `edge`, `edge-faint`, `bar-top`, `float-bottom`, `eyebrow`,
    `figures`, `skeleton`, `wave`, `arrive`, the keyframes, the global reduced-motion rule.
- App-specific stays in the app: `CGlyph` extras (or add them to the layer's icon set if
  generic), `CAuthFrame`, `CCodeInput`, the chat composer, profile / member components.
- Tailwind v4: `main.css` gets `@source "../../layers/ui"` so the layer's classes are generated.

### Tokens and themes

- Adopt **Libellus' `design/build.mjs`** (superset of ours: themed values, easing, opacity,
  blur, elevation, composite text, resets Tailwind defaults, `tokens:check`) as Bookretreats'
  generator; keep `design/tokens.json` per app.
- Rewrite `design/tokens.json` with Libellus' structure and values. Themes:
  - `papier` = Libellus light (the values in use are in `layout-c.css`: its `@theme reference`
    block and `html[data-layout='c']`).
  - `blau` = Bookretreats' palette (`layout-c-blau.css`).
  Themed values switch on `html[data-theme]`. Dark is a later option: leave room, don't build it.
- The prototype mapped Bookretreats' role names (`surface-lowest`, `accent-ink`, …) onto
  Libellus' (`layout-c.css` „role names Libellus has no twin for“). Keep that mapping only as long
  as unported screens need it; step 8 removes whatever is unused.
- CI's „Design tokens are generated“ check and the iOS Swift output must keep working (the iOS
  app is parked, but `Tokens.generated.swift` is still generated).
- Theme switch: `data-theme` set **before first paint** (inline head script reading
  localStorage, key `bookretreats.theme`), so there is no flash. The switch stays where the
  prototype has it: the „Konto“ group at the end of Mein Profil.
- **Decorations are theme properties.** Libellus' cover glow (`UiAmbient`) is driven by its
  `--opacity-glow` token: 0 in Papier and Blau (Bookretreats has no gradients), Libellus keeps
  its value. Components never decide this themselves.
- Fonts: `@fontsource/geist`, `geist-mono`, `newsreader` as **dependencies** (they are dev
  dependencies on the prototype branch); preload the weights used; check the PWA precache.

## 3. Motion: Libellus' system

**Goal:** the owner wants motion „like Libellus“. Replace Bookretreats' „Settling paper“
(`docs/MOTION.md`) with Libellus' system (`~/code/libellus/docs/MOTION.md`), adapted where
Bookretreats has things Libellus doesn't (the map, the member sheet, the chat).

- **Laws** (Libellus): arrive slow, leave fast; move only what changed; follow the finger; state
  before motion. No overshoot — **except** where the system names an exception.
- **Exceptions are part of the system** (owner): the rules cover ~90 %; expressive moments may
  break them, but only as named tokens and a section „Exceptions“ in MOTION.md, never as ad-hoc
  values in a component. Bookretreats' exceptions: the map's marker **drop** and the avatar
  **pop** (springs, overshoot allowed), the Verbinden / Annehmen **sparks**. Keep `spring.avatar`
  (and whatever else they use) as tokens in an `expressive` group.
- **Tokens** into `design/tokens.json` (`$type: duration` and `cubicBezier`):
  - Durations: `instant` 100, `quick` 150, `standard` **250** (today 280), `exit` 200,
    `sheet` 380, `sheetExit` 260, `overlay` 340, `overlayExit` 240, `keyboard` 250,
    `caret` 1100, `wave` 1600.
  - Easings: `standard` (0.2,0,0,1), `exit` (0.4,0,1,1), `sheet` (0.32,0.72,0,1),
    `keyboard` (0.1,0.76,0.55,0.9), `wave` (0.45,0,0.55,1).
  - Bookretreats-only: `gentle` (map camera) and the expressive group (springs for drop / pop).
- **Replace every hard-coded `cubic-bezier`** (12 files today) and raw `ease-out` / `ease-in`
  with tokens. `components/map/motion.ts` uses `Number.parseFloat` on durations, which breaks on
  minified `.25s` — use Libellus' `parseDuration` / `durationToken` / `easingToken`.
- **Vocabulary to implement** (from Libellus): press (scale 0.97 over `instant`, `:active` made
  to work on iOS by `touch-active`), sheets rise over `sheet` / leave over `sheetExit`, overlays
  and confirms (`scrim` + `dialog`), `Reveal` for anything that opens in place (collapsibles,
  „Von dir angefragt“), `ListMotion` for rows coming and going (accepted requests, new
  conversations), `arrive` once after loading (`useArrival`), the skeleton `wave`, the switch knob,
  the code-input caret, the tab bar hiding on scroll, keyboard-following composer.
- **Routes**: no transition between tabs (owner: as Libellus, instant, keep-alive); the
  prototype's tab crossfade goes. Pushed screens: Libellus uses the View Transitions API for the profile push
  (`plugins/profile-transition.client.ts`, `main.css` `page-fade-in/out`, `page-rise/sink`) and
  WAAPI for interruptible flights; pick per push and write it down.
- **Member sheet**: keeps vaul-vue (it needs snap points: medium shows the head over the footer,
  large shows everything); retime vaul to the `sheet` tokens. Simple sheets (GIF picker, phone,
  legal, report) move to `UiSheet`.
- **Reduced motion**: Libellus' global rule (every animation / transition to 1 ms) plus
  crossfade fallbacks for WAAPI motions via `prefersReducedMotion()`.
- **Tests**: port Libellus' `motion.test.ts` (token parsing, `timeAt`) and add unit tests for any
  pure motion math kept (map drop, sheet snap).
- Rewrite `docs/MOTION.md` for Bookretreats on Libellus' text.

## 4. Shell, Friends, chat

- Tab layout: floating glass tab bar with Profil as a tab (Karte · Friends · Profil · Orga for
  admins), no header avatar; Friends' title block (mono date eyebrow, „Guten Abend, Dev“).
  Prototype: `c/shell/CTabsLayout.vue`, `CTabBar.vue`.
- Friends: `c/pages/CFriendsPage.vue` — requests (first as the lit card with what you share,
  the rest as rows), conversations, „Von dir angefragt“ (faces stack, unfolds animated),
  suggestions as a cover shelf with the face on the cover. „Was euch verbindet“ and suggestions
  are computed in the browser by `b/kit/reasons.ts` — port it as an app util for now (decision.md
  follow-up: backend `shared_with()`).
- Chat: `c/pages/CChatPage.vue` + `c/chat/CChatComposer.vue` — floating round back / ⋯ buttons
  with the veil, her name in the bar once the head scrolled away, the head as a book page's head,
  Libellus-style bubbles (scoped CSS over `ChatMessage`), composer pill with actions above.
- Covers: `CCover` uses the prototype's browser lookup (`b/kit/covers.ts`). **Do not ship the
  lookup.** Until covers are stored with the book (decision.md follow-up), `UiCover` draws the
  generated cloth; if the backend task lands first, use the stored URL.

## 5. Profile, member sheet, Bearbeiten, Einstellungen

- Mein Profil and the member sheet share `c/profile/CProfileHead.vue` (option 4 head) and
  `c/profile/CProfileBody.vue` (facts sheet, „Was euch verbindet“, one book shelf, screens,
  Nicht meins). Mein Profil ends with the Konto group (Bearbeiten, Einstellungen, theme).
- Member sheet: `c/member/CMemberSheet.vue` (vaul, medium = grabber + head + footer).
- Profil bearbeiten: `c/pages/CBearbeitenPage.vue` (one group whose rows show their content,
  weekends, invite code card). Back → `/profil`.
- Einstellungen: `c/pages/CEinstellungenPage.vue` + `c/settings/` (row groups, switch rows,
  captions under groups, „Konto löschen“ alone at the foot). Back → `/profil`. (The theme switch
  stays in Mein Profil, not here.)

## 6. Sign-in, Karte, Orga Übersicht

- Sign-in / verify: `c/auth/CAuthFrame.vue` (tilted wall of cloth boards, veil, serif
  wordmark), `CCodeInput.vue`, `c/pages/CSignInPage.vue`, `CVerifyPage.vue`. Sign-up gets the
  same frame.
- Karte: `c/pages/CKartePage.vue` — the original map in C's palette, no avatar over it.
- Orga Übersicht: `c/pages/COrgaPage.vue` (date eyebrow + large title, birthday card, Kreis
  figures — the counts stay here, owner — next weekend card, Sicherheit / Einladungen groups).

## 7. Screens the prototype never built — a small design round first

These still wear only C's colours in the prototype: the profile wizard (`profil/assistent`),
the Bearbeiten sections (`profil/bearbeiten/[section]`), Blockiert, Konto löschen, Rechtliches,
Sign-up, and the Orga's sub-screens (Mitglieder + detail, Wochenenden + detail + neu,
Einladungen + detail + neu, Meldungen + detail, Protokoll, Geburtstage).

Do **not** design them silently. For each group: sketch 2-3 options as HTML in the layer's
language (like `layout-sketches/c-profil.html`, rendered by `scripts/design-variants-sketches.mjs`
on the prototype branch), show the owner, build the chosen one. Most will simply be Libellus'
`TopBar` + `RowGroup` + `Field` patterns; the wizard deserves real options.

## 8. Cleanup

- Delete today's components that no screen uses any more (`App*`, `SectionLabel`,
  `FieldLabel`, old shell pieces), vaul where replaced, the role-name mapping no longer needed.
- Update `docs/DESIGN.md` (Libellus' language, the two themes), `web/AGENTS.md` UI rules (layer,
  `Ui*`, tokens, motion tokens, e2e policy), `docs/parity.md`.
- Re-shoot the guide screenshots.

## After the port: polish rounds

Polish happens **in the real app, after the port** (polishing the prototype would be done twice).
Same loop as the design round: screenshots → owner → fixes, screen by screen. Start list:

- Profile shelves without stored covers look poorer than the prototype — covers backend.
- Empty and loading states of every rebuilt screen (skeleton wave, `EmptyState` art).
- Blau theme pass: every screen once in Blau (the prototype checked Papier more than Blau).
- Motion pass on a real iPhone (sheet, keyboard, tab bar hide, press).

## Suggested staffing

- Step 1: one Sonnet worker, parallel to step 2.
- Steps 2 and 3: one Opus worker each, in order (3 needs 2's tokens). These set the patterns
  everything else copies — review them carefully.
- Steps 4-6: Opus, in order, or in parallel worktrees once 3 is merged (they touch different
  screens; the shell belongs to 4).
- Step 7: a design round with the owner (like this one), then a worker per screen group.
- Step 8: Sonnet.
