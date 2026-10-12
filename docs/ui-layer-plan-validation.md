# Validation of `docs/ui-layer-plan.md`

Phase 1 of fabkho/trappist#154: every factual claim in the plan checked against the code, read-only.
Findings first, then the checklist the Libellus worker starts from, then the proposed corrections as a
diff against the plan. The plan itself is not edited here.

**What was read.** `fabkho/trappist` at `caef459` (`origin/main`, release 1.8.2) and, where the plan's
snapshot matters, at `0f3c2af` (the commit the plan was written against, 54 commits earlier);
`fabkho/libellus` at `677157e5` (`~/code/libellus`, read-only); the published packages
`@nuxt/ui@4.11.3`, `reka-ui@2.11.0` and `vaul-vue@0.4.1` (npm tarballs); c12 3.3.4 as installed in
`~/code/trappist/web/node_modules`; caniuse and the WebKit tracker for anchor positioning. Paths below
are relative to the repo they name: `T:` is trappist, `L:` is libellus.

Verdicts: **✓** holds · **≈** holds with a correction in detail · **✗** wrong · **+** missing from the plan.

## Findings

### F1. The baseline moved (≈)

The plan describes trappist at `0f3c2af`; `main` is now `caef459`. Since then the layer changed in 10
files (`git diff --stat 0f3c2af caef459 -- web/layers/ui`): `components/ui/DateRow.vue` was added
(7a2f407, #135), `plugins/no-focus-zoom.client.ts` was added (bb8d5dc), and `Confirm.vue`
(keyboard lift, f4a29a5), `Icon.vue` (`external`, `mic`, `play`, `pause`), `Row.vue`, `Segmented.vue`,
`Sheet.vue`, `composables/useKeyboardInset.ts` (+233 lines, `pin`/`shown`), `utils/keyboard.ts`
(`keyboardShown`) and the README changed. Every count below is given for `caef459`.

### F2. Trappist inventory (§1)

| Claim | Verdict | Evidence |
|---|---|---|
| 24 components | ✗ 25 now (24 at `0f3c2af`) | `ls T:web/layers/ui/components/ui` — `DateRow.vue` added in #135 |
| 7 composables, 5 utils | ✓ | `T:web/layers/ui/composables/*` (useArrival, useBackDismiss, useHideOnScroll, useKeyboardInset, useModalLayer, useSwipeDown, useUiText), `utils/*` (cloth, haptics, hideOnScroll, keyboard, motion) |
| `ui.css`, `app.config.ts` (`ui.text`), `router.options.ts`, the touch-active plugin | ≈ two plugins | `T:web/layers/ui/plugins/touch-active.client.ts`, `plugins/no-focus-zoom.client.ts` |
| Taken from Libellus at `f9764be` (2026-10-07) | ✓ | `L: git show f9764be5` = 2026-10-07 "Merge pull request #162"; `T:web/layers/ui/README.md:3` |
| ~280 `Ui*` call sites (`UiButton` 72, `UiIcon` 65, `UiSkeleton` 31, `UiRow` 31) | ≈ the per-component numbers match `0f3c2af` exactly, the total does not | `grep -rhoE "<Ui[A-Z]\w+" web/app --include=*.vue`: 317 at `0f3c2af`, 357 at `caef459` (`UiIcon` 78, `UiButton` 72, `UiRow` 47, `UiSkeleton` 34, `UiField` 26, `UiRowGroup` 23) |
| `ShellTabBar.vue` imports `UiTab` through `#ui` | ≈ one of six | `#ui` imports in `T:web/app/components/shell/ShellTabBar.vue:2`, `chat/ChatMessage.vue:5`, `pages/profil/einstellungen/index.vue:2`, `map/motion.ts:1`, `member/funkeln.ts:16`, `profile/shelfFlight.ts:14`; plus the alias in `T:web/vitest.config.ts:26` |
| Themes `papier`/`blau` (default), Swift to `ios/Trappist/UI/Theme/` | ✓ | `T:design/build.mjs:31-38,270` |
| The layer needs no `extends` today | ✓ | `T:web/layers/ui/README.md:13`, `T:web/nuxt.config.ts` has no `extends` |

### F3. Libellus inventory (§1)

| Claim | Verdict | Evidence |
|---|---|---|
| 28 components, ~570 call sites | ≈ 28 ✓; 554 including `components/ui/` itself, 539 outside it | `ls L:web/app/components/ui \| wc -l`; same grep as F2 |
| 10 components call `useI18n()`, incl. `Row` | ✗ 9; `Row` does not | `grep -l useI18n L:web/app/components/ui/*.vue` → BookLine, Button, Confirm, Cover, DateRow, RatingInput, SearchPrompt, Sheet, Stars |
| "Nothing else in `components/ui/` imports app code" | ✗ | `~/utils/cover` (`Ambient.vue:9`, `BookLine.vue:4`, `Cover.vue:25`), `~/utils/keyboard` + `~/composables/useSheetRestore` (`Sheet.vue:22-23`), `~/utils/haptics` + `~/utils/rating` (`RatingInput.vue:9-10`), `~/stores/search` (`SearchPrompt.vue:5`); auto-imported app composables `useDays()` (`DateRow.vue:19`) and `useBookFlight()` (`PressLink.vue`) |
| Tests: motion, keyboard, hide-on-scroll, haptics, glass, cover/rating | ✓ | `L:web/tests/{motion,keyboard,hide-on-scroll,haptics,glass,cover-and-rating,rating-control-and-days}.test.ts` |
| e2e with `expectAccessible` per screen | ✓ (9 spec files use it; trappist has none) | `grep -rl expectAccessible L:web/e2e`; `T:web/e2e` 0 |
| Themes light/dark/sepia + `prefers-color-scheme`, Swift to `design/generated/` | ✓ | `L:design/build.mjs` (sepia fallback, `@media (prefers-color-scheme: dark)` block, `ios: { dir: 'generated/' }`) |
| Regal: `extends: regalLayer()`, `REGAL_LAYER`, `GIGET_AUTH` | ✓ | `L:web/nuxt.config.ts:34`, `L:web/regal.config.ts` header |
| "That is the delivery pattern to reuse for the UI base" | ✗ contradicts decision 1 (public npm package) | plan §6.1 vs §1; only the local-checkout override carries over |
| Regal is untouched by the move | + confirmed | `~/code/regal` (`b82bf40`) has no `Ui*`, `useBackDismiss` or `history.state` use |

### F4. The drift table, pair by pair

`diff L:web/app/components/ui/<X>.vue T:web/layers/ui/components/ui/<X>.vue` for every name in either
folder (lines changed in brackets).

| Component | Where | What differs | Plan said |
|---|---|---|---|
| Ambient | both (2) | import path only (`~/utils/cover` → `../../utils/cloth`) | ✓ "identical or nearly" |
| Avatar | both (30) | layer: `size`, `solid`, `shrink-0`, the photo-fade fix `duration-(--duration-standard)` (`Avatar.vue:52`) | ✓ |
| BookLine | Libellus only | i18n, `~/utils/cover` | ✓ |
| Button | both (4) | `useI18n` → `useUiText` | ✓ (not listed; trivially fine) |
| Checkbox | layer only | — | ✓ |
| Confirm | both (68) | layer: `tone`, default slot, **keyboard lift** (`useKeyboardViewport(…, { pin: true })`, `revealDelta`, `--dialog-lift`/`--dialog-room`), `ui.text` | ≈ keyboard lift missing |
| Cover | both (18) | layer: `kind`, `ui.text`, `../../utils/cloth` | ✓ |
| **DateRow** | **both** (47) | layer (since #135): no i18n/`useDays`; caller passes `text` (the day in words) and `placeholder`; new `icon`; a set day is drawn `text-ink-muted` (Libellus `text-ink`) | ✗ listed as Libellus-only; W5 still plans to move it |
| EmptyState | both (72) | layer: the lamp behind an `art` slot (re-indent) | ✓ |
| Field | both (8) | layer: `hint` | ✓ |
| Icon | both (186) | Libellus 50 names, layer 77. Libellus-only: `hardcover`, `paperback`, `tablet`, `audiobook`. Layer-only: 31 Bookretreats marks. **`share` is in both, identical path** (`T:…/Icon.vue:315`, added 2757814) | ✗ "`share` … Libellus only"; the README line `share is Libellus' own` (`README.md:246`) is stale too |
| IconSegments | Libellus only | generic (`IconName`, `labelledby`, `choose`) | ✓ |
| ListMotion, Progress, Reveal, Switch, SwitchRow, TextArea, TopBar | both (0) | identical | ✓ |
| Pill | both (21) | layer = Libellus + `radio` + press motion (`.pill:active { scale(0.97) }`) + `quick` fade. Libellus' Pill is **itself post-snapshot** (b3093ad4) and was ported into the layer (d18c393) | ✗ plan and task call it "Libellus' newer Pill"; the drawing with press motion is the layer's |
| PressLink | Libellus only | calls `useBookFlight()` (cover flight) — **not generic as is** | ✗ §3 "another app could use them unchanged" |
| RatingInput, SearchPrompt, Stars | Libellus only | domain | ✓ |
| RoundButton | both (6) | Libellus reads `--glass-solid`, `--glass-scale` with fallbacks | ✓ |
| Row | both (12) | layer: `lead` slot **and `as="a"`** | ≈ `as="a"` missing |
| RowGroup | both (8) | layer: `as` | ✓ |
| Segmented | both (45) | layer = Libellus' `compact` (ported, 190fe65: "UiSegmented gains compact (ported from Libellus)") + `disabled` + option `testid` + "no option lit" (`chosen = -1`) | ✗ "`compact` landed twice, independently": it was ported a day after Libellus' 3e68a270 |
| Sheet | both (36) | layer: `cancel`, `SheetRestore` export, `pin: true`, `ui.text` | ✓ (`pin` missing) |
| Skeleton, TabBar | layer only | — | ✓ |

**Drift outside `components/ui/` the table misses (+)** — `diff L:web/app/<f> T:web/layers/ui/<f>`:

- `utils/motion.ts`: Libellus has `addMover`, `moving`, `afterMotion` (`L:web/app/utils/motion.ts:75-104`,
  960cdb9e, after the snapshot), used by `useBookFlight.ts`, `stores/library.ts`, `utils/viewTransition.ts`,
  `pages/book/[key].vue`. The layer lacks them. With both files named `utils/motion.ts` and
  auto-imported, Libellus cannot keep them locally under that name.
- Reduce Motion: Libellus b5912df3 adds `@layer base { @media (prefers-reduced-motion: reduce) { *, ::before, ::after { transition-property: none } } }`
  (`L:web/app/assets/css/main.css`, end) — a real bug fix ("a change of theme washed down the tree
  one level a frame"). The layer's rule (`T:web/layers/ui/assets/css/ui.css:284-292`) predates it.
- Glass reaches past `RoundButton`: Libellus' `@utility glass` mixes `--glass-solid`/`--glass-scale`
  (`L:…/main.css:103-107`; the layer's is plain, `T:…/ui.css:90-94`), and `@utility veil-tint` reads
  `--veil-solid` (`L:…/main.css:110-112`). `html[data-glass]` blocks (`main.css:119-133`) and
  `utils/glass.ts` (a per-device setting in local storage, key `libellus-glass`) are the app's
  setting, not the base's.
- `utils/hideOnScroll.ts`: layer has `MIN_END_PX` (the `barAfterScroll` fix,
  `T:…/utils/hideOnScroll.ts:29`); `utils/keyboard.ts`: layer has `keyboardShown`;
  `composables/useKeyboardInset.ts`: layer has `pin`/`shown`/one shared reader (227 changed lines);
  `useBackDismiss.ts`: only the key (`libellusLayer` → `uiLayer`); `useModalLayer`, `useSwipeDown`,
  `haptics`, `touch-active`: identical; `useArrival`, `useHideOnScroll`: import paths/comment.

**Net:** the layer is ahead on almost every shared component; Libellus is ahead on Glass, the Reduce
Motion fix, `afterMotion`, `PressLink`'s parts, `IconSegments` and four icons. The plan's sentence
"Libellus has the newer behaviour (Glass, press parts, format icons)" holds; "Libellus' newer
`Pill`/`Segmented`" does not, and W2 as written would merge in the wrong direction.

### F5. The README's "Changes against Libellus" checklist (`T:web/layers/ui/README.md:201-305`)

| Item | Verdict | Evidence |
|---|---|---|
| Copy: `ui.text` ← `common.cancel` / `offline` / `etAl` | ≈ incomplete | `DateRow` also used `common.chooseDay` (`L:…/ui/DateRow.vue:35`); with the layer's `DateRow` the caller passes it as `placeholder` |
| `utils/cover.ts` split: names listed | ✓ | `L:web/app/utils/cover.ts` exports `CLOTH_COUNT`, `clothOf`, `thumbhashDataUrl`, `Glow`, `NEUTRAL_GLOW`, `glowOf`, `MIN_SHOWN_SIDE`, `isBlankCover`, re-exports `CoverColors` (defined in `L:web/app/data/books.ts:16`); `formatAuthors` in `L:web/app/utils/books.ts:2`; `T:…/utils/cloth.ts` has all of them |
| `SheetRestore` from `Sheet.vue` | ✓ | `L:web/app/composables/useSheetRestore.ts:4` defines it today |
| History key `uiLayer`; `e2e/support.ts` reads it | ✓ | `L:web/app/composables/useBackDismiss.ts:39`, `L:web/e2e/support.ts:264` |
| Router: Libellus' own `history` option goes | ✓ | `L:web/app/router.options.ts` `history: (base) => { listenForBack(); return keepsForeignLayers(createWebHistory(base)) }` |
| `main.css`: what goes, what stays | ≈ incomplete | stays also: `data-push-transition` (author push, #167) beside `data-profile-transition`, the `html[data-glass]` blocks, the iOS `@supports (-webkit-touch-callout: none)` block (`main.css:46`) unless the base has it |
| touch-active from the layer | ✓ | identical file (`diff` clean) |
| Tests that moved | ✓ | `T:web/tests/ui-{keyboard,hide-on-scroll,haptics,motion,layer}.test.ts` |
| Added: `UiDateRow` "nothing to do" | ✗ it is a reshape for Libellus | callers must now pass `text` (was `relativeDay(model)` inside) and `placeholder`; the set day's colour changes (`text-ink` → `text-ink-muted`) |
| Added: `UiSegmented` "no option lit" | ≈ behaviour change | Libellus lit the first option for an unmatched model (`Math.max(0, …)`) |
| Fixed: avatar fade, `barAfterScroll` | ✓ | `T:…/Avatar.vue:52` vs `L:…/Avatar.vue:35`; `T:…/hideOnScroll.ts:29,67` |
| Generator: "a `spring` group is unitless" | ✗ | the group is `expressive` (`T:design/tokens.json:190`, `T:design/build.mjs:177`), with per-token `$type` for durations and curves (`build.mjs:216-223`) |
| (missing) 28 Libellus files import a moved module by `~/` path | + | `grep -rlE "from '~/(utils/(motion\|haptics\|keyboard\|hideOnScroll\|cover)\|composables/(…))'" L:web/{app,tests,e2e}` → 28 files (`~/utils/motion` 14, `~/utils/cover` 6, `~/utils/haptics` 6, `~/utils/keyboard` 4, …) |
| (missing) `afterMotion`/`addMover`/`moving`, Reduce Motion fix | + | F4 |

### F6. Generator facts (`design/build.mjs`, both repos)

- "Libellus' generator with one change" (README) / "the two copies already differ (theme naming,
  `tracking`, unitless `spring`, Swift keyword escaping)" (plan §3): ≈. `diff L:design/build.mjs T:design/build.mjs`
  shows, trappist-side: `THEMES`/`DEFAULT_THEME`, every theme required for a themed token,
  `letterSpacing` → `tracking`, `unitless = {opacity, expressive}` and `$type`-driven values in the
  default group, Swift keyword escaping, Swift default-theme only (no `Themed`, no `import UIKit`),
  output to `../ios/…`. Libellus-side: `sepia` optional with fallback to `light`, the
  `prefers-color-scheme` block, an inner `[data-theme='light']` room, Swift `Color(light:dark:)` and
  `Themed<CGFloat>`. One config-driven generator needs all of those as options.
- "`design/build.mjs` + `check`" as new work (plan §2 tree, W0 brief "extended with `check`"): ≈
  `--check` exists in both (`T:design/build.mjs:275-331`, `pnpm tokens:check`; same in Libellus). What
  is new is a **contract** check (app tokens ⊇ variables the base reads).
- It needs `style-dictionary` (`T:design/package.json`, `L:design/package.json`); as a package `bin`
  that is a runtime dependency of `@fabkho/ui`. Bookretreats' `design/` is a separate pnpm package,
  checked by `T:.github/workflows/tokens.yml`, and `design/emails.mjs` reads `tokens.json` directly
  (no coupling to `build.mjs`). The plan never says when an app switches to the base's generator.

### F7. Consumption mechanics

- **`extends` from npm (≈, risk).** c12 resolves a bare `extends` entry with
  `resolveModulePath(source)` (exsolve, `c12/dist/index.mjs:301,334-341`) and takes the resolved
  file's directory as the layer root. With an `exports` map and no `"."` entry the resolution fails,
  c12 falls back to `<cwd>/@fabkho/ui` and finds no config — **silently, no layer**. So the map needs
  `".": "./nuxt.config.ts"` (Nuxt's layer-publishing docs use `"main"`, which `exports` overrides).
- **Tailwind `@source` (≈).** True that v4 auto-detection skips git-ignored paths, but Bookretreats
  already has the line (`T:web/app/assets/css/main.css:25-26`, `@import '../../../layers/ui/assets/css/ui.css'`,
  `@source '../../../layers/ui'`): W1 repoints it. The plan's "Same for the PWA precache" has no basis:
  `workbox.globPatterns` (`T:web/nuxt.config.ts`) globs built assets, not sources.
- **`vite.optimizeDeps.include` (✗).** The plan puts the base into `include` (§2, §5). It ships `.vue`/`.ts`
  source and holds module-level state: `useBackDismiss.ts:42-66` (`entries`, `depth`, `installed`, …),
  `useKeyboardInset.ts:91-98` (`reading`, `users`, `pins`). In layer form (W1–W5) nothing imports the
  bare specifier at all — components and composables are registered by absolute path, and
  `tests/vite-deps.test.ts` ignores `#`-imports — and the package's `"."` is `nuxt.config.ts`, which
  must never be pre-bundled for the browser. From W6, pre-bundling `@fabkho/ui/utils/*` while `.vue`
  files import `../../utils/*` relatively would load **two copies** of a stateful module. The base
  belongs in `optimizeDeps.exclude`; `thumbhash` (its one browser dependency) stays in `include`
  (already there, `T:web/nuxt.config.ts:61`). `tests/vite-deps.test.ts` must accept an excluded package.
- **Export map shape (≈).** §2 lists `/components /composables /utils /css /icons`; the code sample uses
  `@fabkho/ui/components/ui/Sheet.vue`. Settle on deep subpath patterns (`"./components/*"`,
  `"./composables/*"`, `"./utils/*"`, `"./css"`, `"./contract"`), no barrels (knip and tree-shaking
  read deep imports best).
- **What W1 must touch that the plan omits (+):** `T:web/vitest.config.ts:26` (`#ui` alias),
  `T:web/tests/motion.test.ts:54` and `T:web/tests/vite-deps.test.ts` (scan `../layers/ui`),
  `T:web/tests/ui-layer.test.ts` (reads `../layers/ui` and the app's `tokens.generated.css` and
  `design/tokens.json` — the glow test is app-specific), `T:web/AGENTS.md:31-33`, comments in
  `T:design/build.mjs:14`, `T:design/tokens.json:118`, `T:web/app/app.config.ts:1`,
  `T:web/nuxt.config.ts:76`, `T:docs/DESIGN.md`, `T:docs/MOTION.md`.
- **`ui-layer.test.ts` cannot move "verbatim" (≈).** It mixes the base's contract (no app imports,
  `cloth`) with the app's (tokens define every variable, glow off in Papier/Blau). Split: the base keeps
  "no app imports" + "README list = what the files read" and publishes the list (`contract.json`,
  required vs. with-fallback — the Glass variables are read with fallbacks and Bookretreats defines
  none); each app keeps "my tokens define every required one" + its own theme assertions.
- **W6 without `extends` (+).** The layer's `nuxt.config.ts` hook (router options), its `#ui` alias,
  `app.config.ts` defaults (and the `AppConfig` typing of `ui.text`) and **both** plugins stop being
  installed; the plan lists only touch-active and the router wiring.
- **npm publishing precondition (+).** `@fabkho/ui` is unpublished (`npm view` → 404), `fabkho/ui` does
  not exist (`gh repo view` → not found), and the scope's owner/credential could not be verified
  (`npm whoami` → ENEEDAUTH). Publishing is CI's job and not from a shell, so W1 can only consume an
  npm version once the owner sets up the scope and a token/trusted publishing. Until then the tag
  itself (`github:fabkho/ui#v0.1.0`) is an immutable pin — consistent with the plan's "never float on
  a branch".

### F8. The dependency cap and the contract

- "Vue + Nuxt only" (§2, decision 3): ✗ already false — `T:web/layers/ui/utils/cloth.ts:1`
  imports `thumbhash`; the generator `bin` needs `style-dictionary`. Name them as exceptions.
- Contract rule 4 "no Reka, no vaul in the base" (plan §2, `README.md:41`) contradicts §2 "Headless
  machinery" and decision 4 ("menu, popover and tooltip may be backed by Reka UI or `@floating-ui/dom`").
  Rule 4 should read "no component framework; a headless helper per widget under §2's rules".
- `UiField` `variant: 'box'` "the treatment Bookretreats uses on some forms" (§2, §3): ✗ no such
  form. The only `<input>`s outside the layer are `CodeInput.vue` (its own boxed code field),
  `CityField.vue` (the rule style), the palettes and pickers. `input.wizard-date`
  (`T:web/app/components/wizard/StepAbout.vue:121,138-165`, a global `<style>`) flattens the native
  **date input** (WebKit centring, Chromium's picker button) inside `UiField` — a `type="date"` fix that
  belongs in `UiField`, not a presentation variant.

### F9. Wave order and dependencies (§4)

- W1 writes `extends: uiLayer()` while §2 writes `extends: ['@fabkho/ui']` (✗ inconsistent; `uiLayer()`
  is the Regal pattern decision 1 dropped).
- W0 "the four ui tests": there are five `ui-*` tests (`T:web/tests/ui-{layer,motion,keyboard,hide-on-scroll,haptics}.test.ts`).
- W2 "Bump both apps": ✗ Libellus is not on the base until W3; only Bookretreats can bump in W2.
- W2 "the new components" vs W5 "IconSegments, PressLink, DateRow": ✗ conflicting; `DateRow` is in
  already (F4), so W5 is `IconSegments` + a de-flighted `PressLink`, and W2 brings no component.
- W2's content per F4: Glass variables (RoundButton + `glass` + `veil-tint`), the Reduce Motion fix,
  `afterMotion`/`addMover`/`moving`, the four format icons, `UiField`'s date fix — not Pill/Segmented.
- W3 ordering: `IconSegments`/`PressLink` stay in Libellus' `components/ui/` until W5, so "one visit to
  the folder" and "`components/ui/` exists nowhere" (W5) need that caveat.
- W4 "both apps' palettes move onto it: `SearchOverlay`, `BookSearchPalette`": ≈ `SearchOverlay` is
  Libellus' (`L:web/app/components/shell/SearchOverlay.vue`); Bookretreats has **two** palettes,
  `T:web/app/components/wizard/BookSearchPalette.vue` and `ScreenSearchPalette.vue`. The Libellus half
  of W4 must run after W3 and belongs to the Libellus worker.
- "Libellus' `Tally` and its tab bar do the same" (action menus as sheets): ≈ `Tally.vue:29` yes; the tab
  bar's `aria-haspopup="dialog"` (`L:web/app/components/shell/TabBar.vue:87`) is the search palette.
- `SafetyMenuButton.vue` `aria-haspopup="dialog"` → `SafetyHost`: ✓ (`T:…/safety/SafetyMenuButton.vue:30`).
  `SelectionMenu.vue` hand-placed, `fixed`, `offsetWidth/Height`, `role="menu"`: ✓
  (`L:web/app/components/reader/SelectionMenu.vue:33-34,67-70`).
- **Chat has no wave (+).** §2 and decision 9 add `UiBubble`/`UiComposer`/`UiMessageRow`, but W0–W7 never
  schedule them. The material is large and app-coupled: `T:web/app/components/chat/ChatMessage.vue`
  (609 lines; imports `~/data/chat`, `~/copy/chat`, `~/stores/chat`), `ChatComposer.vue` (311 lines;
  `useVoiceRecorder`, `~/data/chatVoice`), used by `T:web/app/pages/friends/[id].vue:563,645`.
  Proposed: W4b, after W4 (the composer's popovers and the reaction bar want the overlay plumbing),
  before #152. "Thread row" is ambiguous (a message row vs. a conversation-list row); the correction
  reads it as one message in a thread.
- W1–W2 "Nothing before W4 changes what a member sees": ≈ W2 also brings Libellus' Reduce Motion fix to
  Bookretreats (only under Reduce Motion, and only removing unwanted transitions). Glass with fallbacks
  is pixel-identical (`color-mix(in srgb, X 0%, Y)` = `Y`; `blur(calc(r * 1))` = `blur(r)`).

### F10. Risks (§5)

| Risk | Verdict |
|---|---|
| Tailwind does not scan `node_modules` | ✓ (repoint, not add — F7); the PWA-precache half ✗ |
| Vite optimisation → `include` | ✗ → `exclude` (F7) |
| `router.options.ts` merging doubles Back | ✓ (`L:web/app/router.options.ts` `history`) |
| i18n severance, 10 components | ≈ 9 (+ `DateRow`'s `chooseDay`) |
| e2e key `libellusLayer` → `uiLayer` | ✓ (`L:web/e2e/support.ts:264`) |
| Version skew | ✓ |
| No SSR | ✓ `ssr: false` in `T:web/nuxt.config.ts:48` and `L:web/nuxt.config.ts:36`; no server code in the layer |
| (missing) silent no-layer on a bad export map | + (F7) |
| (missing) duplicate stateful modules | + (F7) |

### F11. The newer claims

- **CSS anchor positioning** (≈). caniuse (fetched 2026-10-12): Chrome/Edge from 125, Safari/iOS from
  26.0, Firefox from 147 — all marked **partial**; Safari full from 27. Known Safari 26 gaps:
  `position-visibility` and `position-anchor: normal`. `position-try-fallbacks: flip-block` is in the
  core. Two corrections to the reader caveat: (1) an anchor must be an **element** — the reader bubble
  anchors to a text selection (`MenuTarget.rect` is a `Box` from `~/reader/engine`), so it needs a proxy
  element placed at the rect, i.e. the measuring stays; (2) the transform issue is not a Safari bug: a
  `fixed` box inside a transformed ancestor uses it as containing block in every browser, and
  transform-aware `anchor()` resolution shipped in Chrome while WebKit only landed it in 2026-05
  (WebKit/standards-positions#558, "implemented in WebKit since 312752@main"), i.e. Safari 27. The
  native `popover` (top layer) side-steps both. WebKit bug 295002 (scroll adjustment for fixed anchored
  boxes) is the one fixed-position anchoring bug on record.
- **`UDrawer` is vaul-vue** (✓). `@nuxt/ui@4.11.3` `dist/runtime/components/Drawer.vue:9` imports
  `DrawerRoot, DrawerRootNested, … from "vaul-vue"` and forwards `activeSnapPoint`, `closeThreshold`,
  `shouldScaleBackground`, `setBackgroundColorOnScale`, `scrollLockTimeout`, `fixed`, `dismissible`,
  `modal`, `nested`, `direction`, `handleOnly`, `snapPoints` (`Drawer.vue:54`). `handle`, `inset`,
  `overlay` and the `close:prevent` event are Nuxt UI's own (`Drawer.vue:23,49,58-63`), not vaul's.
- **Reka UI Drawer / `useDrawerSnapPoints`** (✓, with a version). Present in `reka-ui@2.11.0`
  (`dist/Drawer/*`, `dist/composables/useDrawerSnapPoints.js`: `parseSnapPoint`,
  `SNAP_VELOCITY_THRESHOLD = .5`, `FAST_SWIPE_VELOCITY = .5`, …); first shipped in **2.10.0**
  (2026-06-20; absent in 2.9.0).
- **Licences** (✓ with a caveat). `reka-ui` and `@nuxt/ui`: MIT in `package.json`. `vaul-vue@0.4.1`'s
  tarball has **no licence field and no LICENSE file**; the repository `unovue/vaul-vue` is MIT
  (`gh api repos/unovue/vaul-vue` → MIT), as is `emilkowalski/vaul`. Attribute to the repository.
  `vaul-vue` was last published 2025-03-15 (0.4.1, the version Bookretreats pins) — copying the math
  rather than depending on it is the safer side.
- Bookretreats' member sheet on vaul-vue with detents: ✓ (`T:web/app/components/member/MemberSheet.vue:2,41,272`,
  `member/detents.ts`; z-35/z-36 at `:281,283`); the flow to judge against: `T:web/e2e/sheet.spec.ts:166`.

### F12. Document hygiene

- §6 has two headings (`## 6. Decisions needed from the owner` directly above `## 6. Decisions taken…`).
- §3's table is split by a blank line before the `UiField` row, which renders it as a paragraph.
- §2 "name to pick, e.g. `fabkho/ui-base`" contradicts decision 6 (`@fabkho/ui`, `fabkho/ui`).
- "Nothing is open" — the npm scope/credential and the chat wave are (F7, F9).
- Nuxt Icon row: "~50 curated glyphs" — 77 in the layer today, 81 with the format icons.

## Checklist for the Libellus worker (W3, W4's Libellus half, W5, W6/W7's Libellus half)

Start after the base's `v1.0.0` (W2). Repo `fabkho/libellus`, branches `fabkho/w<n>-<slug>`, one PR per
wave, nothing merges itself. Screens at 390×844 in `light`, `dark`, `sepia`, with `expectAccessible`.

**W3 — adopt the base**

1. `web/package.json`: `@fabkho/ui` pinned (`^1.0.0`, or `github:fabkho/ui#v1.0.0` until published);
   `nuxt.config.ts`: `extends: ['@fabkho/ui', ...regalLayer()]` (check the order with Regal),
   `vite.optimizeDeps.exclude: ['@fabkho/ui']`.
2. `ui.text` from i18n: a plugin that calls `updateAppConfig({ ui: { text: { cancel: t('common.cancel'),
   offline: t('common.offline'), etAl: t('common.etAl') } } })` at start and on every locale change —
   before the first sheet can open.
3. `utils/cover.ts`: delete the names now in the base's `utils/cloth.ts` (list in F5); keep `coverSrc`,
   `coverFallbacks`, `APPLE_BOX`, `OPENLIBRARY_SIZE`, `CoverSize`; `formatAuthors` leaves
   `utils/books.ts`; `data/books.ts` keeps `CoverColors` or imports it from the base (one definition).
4. `composables/useSheetRestore.ts`: import `SheetRestore` from the base's `Sheet.vue`.
5. `e2e/support.ts:264`: `libellusLayer` → `uiLayer`.
6. `app/router.options.ts`: drop the `history` option (the base installs it); keep `scrollBehavior`,
   `tabPlaces`, `data-moving`; `listenForBack`/`keepsForeignLayers` no longer imported from `~/`.
7. `main.css`: replace the parts `ui.css` covers (safe-area vars, utilities, base layer minus
   `color-scheme`, scroll bars, `page-*` keyframes, Reduce Motion — the base has Libellus' fix from W2);
   keep fonts, `html[data-glass]` blocks, the profile **and author** push transitions
   (`data-profile-transition`, `data-push-transition`), `color-scheme` for `dark` and
   `prefers-color-scheme`, the `-webkit-touch-callout` block if `ui.css` lacks it; add
   `@import '@fabkho/ui/css'` and `@source` into the package.
8. Delete `plugins/touch-active.client.ts`; the base's `no-focus-zoom` comes along (harmless: fields ≥ 16 px).
9. `DateRow` callers: pass `:text="relativeDay(day)"` and `:placeholder="t('common.chooseDay')"`; accept
   the set day in `text-ink-muted` or raise it in the base as an additive prop.
10. Repoint the 28 files importing `~/utils/{motion,haptics,keyboard,hideOnScroll,cover}` /
    `~/composables/{useBackDismiss,…}` (grep in F5) — to `#ui/…` while the layer form lasts.
11. Delete `app/components/ui/` except `IconSegments.vue` and `PressLink.vue` (W5); delete the moved
    composables (`useArrival`, `useBackDismiss`, `useHideOnScroll`, `useKeyboardInset`, `useModalLayer`,
    `useSwipeDown`) and utils (`haptics`, `hideOnScroll`, `keyboard`, `motion` — `afterMotion` is in the
    base since W2); keep `utils/glass.ts` and its test.
12. Move `BookLine`, `RatingInput`, `SearchPrompt`, `Stars` to `components/book/` / `components/reading/`
    (their `Ui*` names change → update call sites and test ids if any are derived from names).
13. Tests: drop `motion`, `keyboard`, `hide-on-scroll`, `haptics` (they live in the base); add the app
    half of `ui-layer.test.ts` (tokens ⊇ the base's `contract.json` required list).
14. `design/`: switch to the base's generator with Libellus' config (themes `light`/`dark`/`sepia`,
    `sepia` → `light` fallback, `dark` as `prefers-color-scheme`, Swift `Themed` to `design/generated/`);
    `tokens:check` must reproduce today's files byte-for-byte.
15. What the base adds visibly for Libellus (list in the PR): `barAfterScroll` short-page rule, the
    avatar photo fade, `Pill` press motion + fade, `Segmented` "no option lit", `Confirm` keyboard lift.

**W4 (Libellus half, after the base's W4 release)** — `shell/SearchOverlay.vue` onto `UiSearchPalette`
(book results, covers and book-shaped loading as slot content; the veil via the base, `veil-tint`
kept); `reader/SelectionMenu.vue` onto `UiPopover` only if the spike's proxy-anchor approach holds in the
reader's transformed layer, otherwise it keeps its measured placement.

**W5** — `IconSegments` into the base unchanged; `PressLink` into the base without `useBookFlight`
(the base emits `press` and handles `data-press-to`; Libellus wraps it or listens to start the flight).
`app/components/ui/` is gone afterwards.

**W6/W7 (Libellus half)** — `imports: false`, `components: []`; explicit imports for ~540 `Ui*` call
sites and every composable/store; install the two plugins, router wiring and `ui.text` defaults
explicitly; knip in CI; `web/AGENTS.md`, `docs/DESIGN.md`, `docs/MOTION.md` point at the base.

## Proposed corrections to the plan

Applies cleanly to `docs/ui-layer-plan.md` as committed with this report (`patch -p1 < …` from the repo
root, or `git apply`).

```diff
--- a/docs/ui-layer-plan.md
+++ b/docs/ui-layer-plan.md
@@ -4,7 +4,9 @@
 layer exists, Bookretreats runs on it, and what is left is to give it a home of its own and move
 Libellus onto it. This is the plan for that wave. Written from an analysis of both repos on
 2026-10-12: `fabkho/trappist` `main` (`0f3c2af`) and `fabkho/libellus` `main` (`677157e5`), read
-side by side at `~/code/trappist` and `~/code/libellus` (sibling checkout, read-only).
+side by side at `~/code/trappist` and `~/code/libellus` (sibling checkout, read-only). Validated
+and corrected against `fabkho/trappist` `main` at `caef459` (release 1.8.2, 54 commits later; the
+layer changed in 10 files since) — `docs/ui-layer-plan-validation.md` has the evidence.
 
 The shape of the answer is already decided by the layer's own README
 (`web/layers/ui/README.md`): one base of components, composables and utilities, tokens only
@@ -21,25 +23,31 @@
   events, CSS utility names and token names are Libellus', and every improvement is additive
   (a new optional prop, a new token, a fixed bug) and listed under "Changes against Libellus" in
   the layer's README.
-- Contents: 24 components (`Ui*`), 7 composables, 5 utils, `assets/css/ui.css`, `app.config.ts`
-  (`ui.text`), `router.options.ts`, the `touch-active` plugin, and the README contract — which
-  lists every CSS variable the layer reads and is pinned by `web/tests/ui-layer.test.ts`.
-- The app consumes it heavily: ~280 `Ui*` call sites (`UiButton` 72, `UiIcon` 65, `UiSkeleton` 31,
-  `UiRow` 31, …). `app/components/shell/ShellTabBar.vue` wraps `UiTabBar` and imports the layer's
-  `UiTab` type through the `#ui` alias.
+- Contents: 25 components (`Ui*`; `UiDateRow` joined in #135), 7 composables, 5 utils,
+  `assets/css/ui.css`, `app.config.ts` (`ui.text`), `router.options.ts`, two plugins
+  (`touch-active`, `no-focus-zoom`), and the README contract — which lists every CSS variable the
+  layer reads and is pinned by `web/tests/ui-layer.test.ts`.
+- The app consumes it heavily: ~360 `Ui*` call sites (317 at `0f3c2af`, 357 at `caef459`:
+  `UiIcon` 78, `UiButton` 72, `UiRow` 47, `UiSkeleton` 34, …). Six app files import from the
+  layer through the `#ui` alias (`ShellTabBar.vue` for `UiTab`, `ChatMessage.vue`, the profile
+  settings page, `map/motion.ts`, `member/funkeln.ts`, `profile/shelfFlight.ts`), plus the
+  `#ui` alias in `vitest.config.ts`.
 - Themes: `papier` and `blau` (default), generated by `design/build.mjs` from
   `design/tokens.json` into `web/app/assets/css/tokens.generated.css`, plus
   `ios/Trappist/UI/Theme/Tokens.generated.swift` for the parked iOS app.
 
 ### Libellus (`~/code/libellus`)
 
-- `web/app/components/ui/` is the original home of the system: 28 components, `Ui*` names, ~570
-  call sites in the app. Its utilities live in `app/assets/css/main.css`, its motion/keyboard/
+- `web/app/components/ui/` is the original home of the system: 28 components, `Ui*` names, ~540
+  call sites in the rest of the app. Its utilities live in `app/assets/css/main.css`, its motion/keyboard/
   haptics/cover math in `app/utils/` and `app/composables/`.
-- **Coupling to sever**: 10 components call `useI18n()` (`BookLine`, `Button`, `Confirm`, `Cover`,
-  `DateRow`, `RatingInput`, `Row`, `SearchPrompt`, `Sheet`, `Stars`) — the layer's versions take
-  copy through props/slots and `ui.text` instead. Nothing else in `components/ui/` imports app
-  code.
+- **Coupling to sever**: 9 components call `useI18n()` (`BookLine`, `Button`, `Confirm`, `Cover`,
+  `DateRow`, `RatingInput`, `SearchPrompt`, `Sheet`, `Stars`; `Row` does not) — the layer's
+  versions take copy through props/slots and `ui.text` instead. Other app couplings in the
+  folder: `~/utils/cover` (`Ambient`, `BookLine`, `Cover`), `~/utils/keyboard` and
+  `~/composables/useSheetRestore` (`Sheet`), `~/utils/haptics` + `~/utils/rating` (`RatingInput`),
+  `useSearchStore` (`SearchPrompt`), `useDays` (`DateRow`) and `useBookFlight` (`PressLink`).
+  The first three go away with the move to the base; the last three are domain couplings.
 - Tests are the deeper of the two: `motion.test.ts`, `keyboard.test.ts`, `hide-on-scroll.test.ts`,
   `haptics.test.ts`, `glass.test.ts` plus the cover/rating tests, and Playwright e2e with an
   `expectAccessible` scan per screen (both themes).
@@ -48,39 +56,52 @@
   native app yet).
 - It already consumes a Nuxt layer from a private repo — **Regal** (`regal.config.ts`):
   `extends: regalLayer()`, a local checkout when `REGAL_LAYER` is set, otherwise the private repo
-  `fabkho/regal` downloaded with `GIGET_AUTH`. That is the delivery pattern to reuse for the UI
-  base.
+  `fabkho/regal` downloaded with `GIGET_AUTH`. The UI base does **not** reuse that pattern (it is
+  public and versioned on npm, decision 1); only the local-checkout override carries over
+  (`pnpm.overrides` / `link:`).
 
 ### What has drifted (layer ↔ Libellus today)
 
 | | Layer only (Libellus must take) | Libellus only (needs a home) | Both, in different shape |
 |---|---|---|---|
-| Components | `Checkbox`, `Skeleton`, `TabBar` | `BookLine`, `DateRow`, `IconSegments`, `PressLink`, `RatingInput`, `SearchPrompt`, `Stars` | `Avatar`, `Confirm`, `Cover`, `EmptyState`, `Field`, `Icon`, `Pill`, `RowGroup`, `Segmented`, `Sheet` |
-| Behaviour | `UiCheckbox`, `UiSkeleton`, generic `UiTabBar`, `UiConfirm.tone` + default slot, `UiSheet.cancel`, `UiField.hint`, `UiRow.lead`, `UiRowGroup.as`, `UiCover.kind`, `UiAvatar.size`/`solid`, `UiEmptyState.art`, `UiPill.radio` + press motion, `UiSegmented.disabled` + option `testid` | the Glass setting (`--glass-solid`, `--glass-scale`, `utils/glass.ts`), `UiPressLink`'s `data-press-to` parts, the format icons (`hardcover`, `paperback`, `audiobook`, `tablet`) and `share` in `Icon` | `Segmented.compact` landed **twice, independently** (Libellus' Profile Glass row, Bookretreats' „Auf diesem Gerät“); `Icon` is a union both ways; `RoundButton` differs by the glass variables |
+| Components | `Checkbox`, `Skeleton`, `TabBar` | `BookLine`, `IconSegments`, `PressLink`, `RatingInput`, `SearchPrompt`, `Stars` | `Avatar`, `Confirm`, `Cover`, `DateRow`, `EmptyState`, `Field`, `Icon`, `Row`, `RowGroup`, `Sheet` (layer ⊇ Libellus); `Pill`, `Segmented` (layer ⊇ Libellus: ported from Libellus after the snapshot, then extended); `RoundButton` (Libellus ahead: glass variables) |
+| Behaviour | `UiCheckbox`, `UiSkeleton`, generic `UiTabBar`, `UiConfirm.tone` + default slot + keyboard lift, `UiSheet.cancel` + `pin`, `UiField.hint`, `UiRow.lead` + `as="a"`, `UiRowGroup.as`, `UiCover.kind`, `UiAvatar.size`/`solid`, `UiEmptyState.art`, `UiPill.radio` + press motion, `UiSegmented.disabled` + option `testid` + "no option lit", `UiDateRow` `text`/`icon` (no i18n), `useKeyboardViewport` `pin`/`shown`, `keyboardShown`, `no-focus-zoom`, the `barAfterScroll` and avatar-fade fixes | the Glass setting (`--glass-solid`, `--glass-scale`, `--veil-solid` read by `RoundButton`, the `glass` and `veil-tint` utilities; the `html[data-glass]` blocks and `utils/glass.ts` are the app's setting), the Reduce Motion fix (`transition-property: none` in the base layer, b5912df3), `afterMotion` / `addMover` / `moving` in `utils/motion.ts` (used by 4 other app files), `UiPressLink`'s `data-press-to` parts, `UiIconSegments`, the format icons (`hardcover`, `paperback`, `audiobook`, `tablet`) | `Icon`: the layer has every Libellus glyph but the four format icons (`share` is in both, identical) plus 31 of Bookretreats'; `DateRow`: the layer's takes the day in words from the caller (`text`), Libellus' formats it itself (`useDays`, `common.chooseDay`) |
 
-`ListMotion`, `Progress`, `Reveal`, `Switch`, `SwitchRow`, `TextArea`, `TopBar`, `Ambient` are
-identical or nearly so. The layer's `EmptyState` is Libellus' with the lamp moved behind an `art`
-slot — an additive change, not a fork.
+`ListMotion`, `Progress`, `Reveal`, `Switch`, `SwitchRow`, `TextArea`, `TopBar` are identical;
+`Ambient`, `Button` differ only in an import path or `ui.text`. The layer's `EmptyState` is
+Libellus' with the lamp moved behind an `art` slot — an additive change, not a fork.
+`Segmented.compact` did **not** land twice: Bookretreats ported it from Libellus (190fe65, the day
+after Libellus' 3e68a270), and `Pill` likewise (d18c393).
 
-So neither side is simply ahead: the layer has the richer API surface, Libellus has the newer
-behaviour (Glass, press parts, format icons) and the deeper tests. Reconciling that is the real
-work of the wave; moving files is not.
+So the layer is ahead on almost every shared component — Libellus takes those in W3 — and Libellus
+is ahead on the Glass variables, the Reduce Motion fix, `afterMotion`, the press parts, the icon
+segments and the format icons, plus the deeper tests. Reconciling that is the real work of the
+wave; moving files is not.
 
 ## 2. The shared base
 
-**A new public repo** (name to pick, e.g. `fabkho/ui-base`), published to npm as a scoped package.
+**A new public repo**, `fabkho/ui` (decision 6), published to npm as `@fabkho/ui`.
 Holding:
 
 ```
-package.json          `@fabkho/ui`, exports map: /components /composables /utils /css /icons, `bin`
+package.json          `@fabkho/ui`; exports: "." → nuxt.config.ts (c12 resolves `extends` through it),
+                      "./components/*", "./composables/*", "./utils/*", "./css", "./contract"; `bin`;
+                      dependencies: thumbhash (utils/cloth.ts), style-dictionary (the `bin`)
+nuxt.config.ts        the layer entry (`#ui` alias, the router-options hook), as today
+app.config.ts         `ui.text` defaults
 components/ui/*.vue   the base components
 composables/*.ts      useModalLayer, useBackDismiss, useSwipeDown, useKeyboardInset, …
 utils/*.ts            motion, haptics, keyboard, hideOnScroll, cloth
-plugins/              touch-active (each app installs it explicitly)
+plugins/              touch-active, no-focus-zoom (each app installs them explicitly from W6)
+router.options.ts     listenForBack + keepsForeignLayers (each app wires it explicitly from W6)
 icons/                one file per glyph — the extension point for an app's own marks
 assets/css/ui.css     utilities, base styles, keyframes, Reduce Motion
-design/build.mjs      the token generator + `check` (the contract), config-driven (themes, outputs)
-tests/                ui-layer.test.ts (the contract), motion, keyboard, hide-on-scroll, haptics
+contract.json         every variable the base reads (required / with fallback) — what the app test reads
+bin/fabkho-ui.mjs     the token generator: `tokens` and `tokens --check` (generated files current) and
+                      `contract` (the app's tokens define every required variable), config-driven
+                      (themes, default, per-theme fallback, outputs, Swift on/off/themed)
+tests/                the contract (no app imports; README list = contract.json = what files read),
+                      motion, keyboard, hide-on-scroll, haptics, cloth
 README.md             the contract: every variable the base reads, the API policy
 docs/catalogue.md     (optional) one screenshot per component per theme
 ```
@@ -99,30 +120,37 @@
 veil, its states and a plain loading skeleton; Libellus' book results, covers and book-shaped
 loading are slot content in `app/components/`.
 
-Chat joins the base for #152 (buddy reads): the message bubble, the composer bar and the thread
-row as `UiBubble`, `UiComposer`, `UiMessageRow` — what a chat screen is made of, with the sender,
-the text and the actions in slots. Bookretreats' chat moves onto them; a buddy read composes them.
+Chat joins the base for #152 (buddy reads): the message bubble, the composer bar and the message
+row (one message in a thread: side, run grouping, time, reactions anchor) as `UiBubble`,
+`UiComposer`, `UiMessageRow` — what a chat screen is made of, with the sender, the text and the
+actions in slots. Bookretreats' chat (`components/chat/ChatMessage.vue`, `ChatComposer.vue`, the
+thread page `pages/friends/[id].vue`) moves onto them without a visible change; voice, photos,
+GIFs, the phone card and every word stay in the app as slot content. A buddy read composes them.
+It gets its own wave (W4b), after the overlay wave and before #152.
 
 Two rules for the differences between apps:
 
 - **A theme value (CSS variable)** when the difference is a colour, radius, stroke, shadow or
   duration: the label's colour, the rule's weight, the glow's opacity.
-- **An additive prop or slot** when the difference is structural: `UiField` gets a `variant`
-  (`'rule'` — the label over a hairline rule, today's shape — or `'box'`, the label in a bordered
-  field, the treatment Bookretreats uses on some forms) instead of an app reaching into the
-  component's internals with global CSS (as `input.wizard-date` does today).
+- **An additive prop or slot** when the difference is structural — a `variant` only once an app
+  actually draws a second presentation (no Bookretreats form uses a bordered "box" field today;
+  `CodeInput` is its own component). What `input.wizard-date` does today (global CSS in
+  `wizard/StepAbout.vue` flattening WebKit's/Chromium's native date input inside `UiField`) is a
+  `type="date"` normalisation every app needs: it moves into `UiField` itself as a fix, so no app
+  reaches into the component's internals.
 
 Copy, data, routes and stores stay in the apps.
+
 **Consumption** — an npm package, consumable two ways: as a Nuxt layer (`extends`) while
 auto-imports still run (W1–W5, zero call-site churn), and through its **export map** once W6 turns
 them off. No Nuxt module is needed for either (§2, "What the base takes as a dependency").
 
 ```ts
-// W1–W5 (layer form, auto-registration as today)
+// W1–W5 (layer form, auto-registration as today; c12 resolves the package's "." export)
 extends: ['@fabkho/ui'],
 
 // W6 on (explicit imports, what knip can see)
-import UiSheet from '@fabkho/ui/components/ui/Sheet.vue'
+import UiSheet from '@fabkho/ui/components/Sheet.vue'
 import { durationToken } from '@fabkho/ui/utils/motion'
 // development against a local checkout: pnpm.overrides: { '@fabkho/ui': 'link:../ui' }
 ```
@@ -130,21 +158,32 @@
 Each app needs, in the same change as the switch:
 
 - `main.css`: `@import '@fabkho/ui/css'` (or the `ui.css` path) after the app's own tokens, and
-  `@source '<the package>/components'` so Tailwind v4 generates its classes;
-- `nuxt.config.ts`: the package in `vite.optimizeDeps.include` (trappist's rule, checked by
-  `tests/vite-deps.test.ts`);
-- one explicit line each for `touch-active` and the Back/scroll router wiring the layer used to
+  `@source '<path to node_modules/@fabkho/ui>'` so Tailwind v4 generates its classes (Bookretreats
+  already has both, pointing at `layers/ui`; the lines are repointed, not added);
+- `nuxt.config.ts`: the package in `vite.optimizeDeps.exclude`, **not** `include`. It ships
+  source (`.vue`, `.ts`) and holds module-level state (`useBackDismiss`'s layer stack, the shared
+  keyboard reader in `useKeyboardInset`); pre-bundling it would give an app's
+  `import … from '@fabkho/ui/utils/…'` a second copy of a module the components import
+  relatively. `tests/vite-deps.test.ts` learns that an excluded package is fine;
+- `vitest.config.ts`: the `#ui` alias points into the package (until W6 retires it);
+- from W6 (no `extends`): one explicit line each for `touch-active`, `no-focus-zoom`, the
+  Back/scroll router wiring, and the `ui.text` defaults + `AppConfig` typing the layer used to
   install by file scanning.
+
 **Contract** — unchanged from the layer README, and now binding for both apps:
 
 1. The base imports nothing from an app. Copy comes through props and slots; the few words it says
    itself come from `ui.text` (set with `updateAppConfig` on locale change — Libellus' i18n move).
 2. Design tokens only as CSS variables and Tailwind theme names; the app supplies the values from
-   its own `design/tokens.json` → `tokens.generated.css`. `tests/ui-layer.test.ts` runs in each
-   app and fails when the base reads a variable the app does not define.
-3. Decorations are theme properties (`--opacity-glow`, `--opacity-halo`, and the Glass pair below),
-   never a component's choice.
-4. Only colours change between themes, never layout; no Reka, no vaul in the base.
+   its own `design/tokens.json` → `tokens.generated.css`. The base's `contract.json` lists every
+   variable it reads (required, or read with a fallback such as `var(--glass-solid, 0%)`);
+   `tests/ui-layer.test.ts` runs in each app against that list and fails when a required one is
+   missing from the app's tokens. The base's own test keeps the list equal to what its files read.
+3. Decorations are theme properties (`--opacity-glow`, `--opacity-halo`, and the Glass variables
+   below), never a component's choice.
+4. Only colours change between themes, never layout. No component framework in the base; a
+   headless helper only per widget under the rules of "Headless machinery" below (today: none —
+   the physics W4 copies from vaul-vue/Reka are source, not a dependency).
 5. **Additive API policy**: a new optional prop, a new slot, a new token, a fixed bug. Never a
    renamed or reshaped API. Every change is listed in the base's README changelog, so an app bump
    is a checklist.
@@ -156,7 +195,7 @@
 | Toggle | How it is expressed |
 |---|---|
 | Cover glow / ambient light | `--opacity-glow`, `--opacity-halo` (0 in Papier and Blau) |
-| Glass transparency (Libellus' „Glass“ setting) | `--glass-solid`, `--glass-scale`, read with fallbacks (`var(--glass-solid, 0%)`) — **to add to the contract** |
+| Glass transparency (Libellus' „Glass“ setting) | `--glass-solid`, `--glass-scale`, `--veil-solid`, read with fallbacks (`var(--glass-solid, 0%)`) by `UiRoundButton`, the `glass` and `veil-tint` utilities — **to add to the contract** (as "with fallback"); the `html[data-glass]` values and `utils/glass.ts` stay Libellus' |
 | Avatar photo, fill, size | `UiAvatar` `photo`, `solid`, `size` |
 | Cover kind (book spine vs poster) | `UiCover` `kind` |
 | Sheet with or without Cancel | `UiSheet` `cancel` |
@@ -166,7 +205,7 @@
 | Empty state's illustration | `UiEmptyState` `art` slot |
 | Row's leading face instead of an icon | `UiRow` `lead` slot |
 | Tab bar behaviour | `UiTabBar` `items`, `exact`, `hideOnScroll`, `icon-<key>` slots |
-| Reduce Motion | the global rule in `ui.css`, per user preference |
+| Reduce Motion | the global rule in `ui.css` (with Libellus' `transition-property: none` fix), per user preference |
 
 **Versioning and distribution.** Version, lightly. The two apps deploy on their own cadences and
 must be able to move, pin and roll back independently, and the base's changelog is the checklist
@@ -176,13 +215,17 @@
 Dependabot opens it, `tests/ui-layer.test.ts` is the gate. No semver discipline beyond that:
 additive change = minor; anything that renames or reshapes = major and does not happen by policy.
 The one thing not to do is float on a branch (`github:…#main`): two deployed apps would pick up
-the base's newest state on their next build, with no changelog and no way back.
+the base's newest state on their next build, with no changelog and no way back. Until the first
+CI publish exists (it needs the `@fabkho` npm scope and a token or trusted publishing — the
+owner's), an app may pin the tag itself (`github:fabkho/ui#v0.1.0`): immutable, so allowed.
 
 ### The dependency cap (i18n and everything else)
 
 The base may depend on **Vue, Nuxt's auto-imports (`useAppConfig`, `useRoute`, `navigateTo`, …),
-vue-router's types, and its own files.** Nothing else: no `@nuxtjs/i18n`, no Pinia, no Supabase,
-no `~/` or `@/` imports (the layer README's rule 1, now a hard cap).
+vue-router's types, and its own files** — plus two named exceptions that exist today: `thumbhash`
+(`utils/cloth.ts`, the cover placeholder) and `style-dictionary` (only the generator `bin`, never
+the browser). Nothing else: no `@nuxtjs/i18n`, no Pinia, no Supabase, no `~/` or `@/` imports
+(the layer README's rule 1, now a hard cap).
 
 Copy is where the cap shows. A component never assembles sentences with a translation library and
 never ships an app's words; it takes copy through props and slots, and for the few words it says
@@ -202,7 +245,8 @@
 
 Auto-imports are off in the base and in both apps (`imports: false`, `components: []`): every
 component, composable and util is imported by name — inside the base by relative path, from an app
-through the package's export map (`@fabkho/ui/components`, `/composables`, `/utils`, `/css`).
+through the package's export map (`@fabkho/ui/components/*`, `/composables/*`, `/utils/*`, `/css`;
+deep subpaths, no barrels).
 What it buys is static analysis: knip (or fallow) can see the whole graph and report unused
 components, unused exports and dead composables — information auto-imports hide from it, and in an
 agent-driven codebase that is worth more than the typing it saves. It is also what retires the
@@ -213,8 +257,8 @@
 
 | Candidate | Verdict | Why |
 |---|---|---|
-| **A Nuxt module** (`modules: ['@fabkho/ui']`) | Not now; a thin one later if app #3 wants it | A module's levers are `addComponentsDir` / `addImports` — exactly what W6 switches off — plus three lines of glue (css, `@source`, `optimizeDeps`) each app writes fine itself, and build-time checks the CLI already covers (`design/build.mjs check`, the token contract). The package works as a layer and as explicit imports either way. A ~50-line module can be added later for zero-config wiring and build-time contract warnings without changing the package. |
-| **Nuxt Icon** (`@nuxt/icon`) | No | The icons are hand-drawn marks on the design language's grid (`--stroke-icon`, `--size-tab-icon`, `bold`) — ~50 curated glyphs, not a catalogue. The module fetches iconify sets at runtime, wrong for two offline-first PWAs unless every collection is bundled and CSS mode is on, and it would be a module dependency in a base that takes none. Take its *idea* instead: one file per glyph in `icons/`, so an app adds its own marks (Libellus' format icons) without touching base code. Revisit only if a third app needs hundreds of icons. |
+| **A Nuxt module** (`modules: ['@fabkho/ui']`) | Not now; a thin one later if app #3 wants it | A module's levers are `addComponentsDir` / `addImports` — exactly what W6 switches off — plus three lines of glue (css, `@source`, `optimizeDeps.exclude`) each app writes fine itself, and build-time checks the CLI already covers (`fabkho-ui tokens --check`, `fabkho-ui contract`). The package works as a layer and as explicit imports either way. A ~50-line module can be added later for zero-config wiring and build-time contract warnings without changing the package. |
+| **Nuxt Icon** (`@nuxt/icon`) | No | The icons are hand-drawn marks on the design language's grid (`--stroke-icon`, `--size-tab-icon`, `bold`) — 81 curated glyphs once the format icons join (77 in the layer today), not a catalogue. The module fetches iconify sets at runtime, wrong for two offline-first PWAs unless every collection is bundled and CSS mode is on, and it would be a module dependency in a base that takes none. Take its *idea* instead: one file per glyph in `icons/`, so an app adds its own marks without touching base code. Revisit only if a third app needs hundreds of icons. |
 | **`@morev/vue-transitions`** (the expand/move transitions) | Copy the technique, not the package (MIT) | Its `TransitionExpand` auto-height handling and the `transition-expand group no-move` trick are exactly the fiddly parts of `UiReveal` and `UiListMotion` — interruption, rows moving while the container resizes. Take those internals into the two components with attribution, keeping motion tokens and the global Reduce Motion rule as the base's only motion vocabulary. Installing it would make its millisecond / `easing`-string props and its own styles the motion API of the base. |
 
 ### Headless machinery (Zag, Ark UI, Reka) — per widget, never as the base
@@ -227,8 +271,8 @@
 
 | Widget | What backs it |
 |---|---|
-| Tooltip / popover / menu **positioning** | **CSS anchor positioning** (`anchor-name`, `position-anchor`, `position-area`, `anchor()` / `anchor-size()`) plus the native `popover` attribute. Baseline newly available: Chrome/Edge 125+, Safari 26+ (iOS included, 2025-09), Firefox 147+. The reader bubble's flip above-or-below is `position-try-fallbacks: flip-block`. No floating-ui, no Popper. Two caveats: guard with `@supports (position-anchor: --a)` for iOS below 26, and Safari has bugs with anchored `position: fixed` inside transformed containers — exactly the reader's situation, so its bubble either moves out of the transformed layer or keeps its measured placement. |
-| Modal / sheet / confirm | `UiSheet` / `UiConfirm` keep their chrome and semantics (copy, tokens, `cancel`, system Back, keyboard inset). For the **physics**, the code worth copying (MIT, attributed) is **vaul-vue's** — Nuxt UI's `UDrawer` turns out to be a themed shell over it (its props are vaul's 1:1: `snapPoints`, `activeSnapPoint`, `closeThreshold`, `scrollLockTimeout`, `fixed` for the keyboard, `handleOnly`, `shouldScaleBackground`, `nested`), so the drag/snap/velocity math lives in vaul-vue, not in Nuxt UI. Reka UI 2.x Drawer and its `useDrawerSnapPoints` are the second reference. A plain centred modal is the native `<dialog>` element. Decide by spike in W4 (below). |
+| Tooltip / popover / menu **positioning** | **CSS anchor positioning** (`anchor-name`, `position-anchor`, `position-area`, `anchor()` / `anchor-size()`) plus the native `popover` attribute (top layer: no transformed or clipping ancestor can trap it). Shipped in Chrome/Edge 125, Safari 26 (iOS included, 2025-09) and Firefox 147; caniuse marks all of them "partial" (Safari 26.x lacks `position-visibility` and `position-anchor: normal`; full support from Safari 27), so the base uses only the core (`position-area`, `anchor()`, `position-try-fallbacks: flip-block`) and guards it with `@supports (position-anchor: --a)`, with a measured placement as the fallback for iOS below 26. An anchor must be an **element**: the reader bubble anchors to a text selection, so it needs a positioned proxy element at the selection's rect (still measured in JS) — anchoring removes the clamp-and-flip arithmetic, not the measuring. Transforms: until transform-aware anchoring (Chrome; WebKit landed it 2026-05, so Safari 27) `anchor()` resolves against the untransformed box, and a `position: fixed` element inside a transformed ancestor is positioned against that ancestor in every browser — so the bubble either goes into the top layer (`popover`) or keeps its measured placement. No floating-ui, no Popper. |
+| Modal / sheet / confirm | `UiSheet` / `UiConfirm` keep their chrome and semantics (copy, tokens, `cancel`, system Back, keyboard inset). For the **physics**, the code worth copying (MIT, attributed to `unovue/vaul-vue` — its npm tarball ships no licence file, so the attribution names the repository) is **vaul-vue's** — Nuxt UI's `UDrawer` (4.11) is a themed shell over it (`DrawerRoot` … from `vaul-vue`; it forwards vaul's `snapPoints`, `activeSnapPoint`, `closeThreshold`, `scrollLockTimeout`, `fixed`, `handleOnly`, `shouldScaleBackground`, `nested`, `dismissible`, `modal`; `handle`, `inset`, `overlay` and `close:prevent` are Nuxt UI's own), so the drag/snap/velocity math lives in vaul-vue, not in Nuxt UI. Reka UI's own Drawer (since 2.10.0) and its `useDrawerSnapPoints` are the second reference. A plain centred modal is the native `<dialog>` element. Decide by spike in W4 (below). |
 | Menu / dropdown **state** (open/close, focus, typeahead, `aria`) | small enough to hand-roll over native `popover` + CSS anchoring; Reka UI's Popover/Menu if it grows submenus or combobox behaviour. |
 | Combobox / date range / nested submenus | Zag-backed, one widget at a time, when one actually arrives. |
 
@@ -241,16 +285,18 @@
 | Item | Decision | Why |
 |---|---|---|
 | `Checkbox`, `Skeleton`, `TabBar` | stay in the base; Libellus takes them | generic, and `Skeleton`/`TabBar` are used heavily in Bookretreats |
-| `IconSegments`, `PressLink`, `DateRow` | into the base | another app could use them unchanged: a row of icon choices, a press link with `data-press-to` parts, a date row with min/max |
+| `IconSegments`, `PressLink` | into the base (`DateRow` is there already, #135) | `IconSegments` is generic as it is (a row of icon choices). `PressLink` is not: it calls `useBookFlight()` — the base takes the press-to-load link with its `data-press-to` parts and a `press` event, and the cover flight stays Libellus' (a wrapper or a listener on `press`) |
 | `BookLine`, `RatingInput`, `SearchPrompt`, `Stars` | stay in Libellus (app level) | book domain: a book's metadata line, ratings, the library's search prompt. `Stars` moves only if Bookretreats ever rates something |
-| `Icon` | merge into one set: the base keeps the union of both, named as each app names them | the base already carries Bookretreats' marks; Libellus' `share` and format icons belong beside them |
-| `Pill`, `Segmented` | one implementation each: the base's API with Libellus' newest drawing (press motion, `compact` widths) | both apps converged on the same features independently; take the better of both |
-| `RoundButton` and the glass variables | the base reads `--glass-solid` / `--glass-scale` with fallbacks, as Libellus' does | the Glass setting is a theme property; an app without it gets today's look |
+| `Icon` | merge into one set: the base keeps the union of both, named as each app names them | the base already carries Bookretreats' marks and `share`; Libellus' four format icons belong beside them |
+| `Pill`, `Segmented` | nothing to merge: the base's are already Libellus' plus Bookretreats' additions (`radio`, press motion; `disabled`, option `testid`, "no option lit"); Libellus takes them in W3 | both were ported from Libellus after the snapshot (d18c393, 190fe65) |
+| `RoundButton` and the glass variables | the base reads `--glass-solid` / `--glass-scale` / `--veil-solid` with fallbacks, as Libellus' does, in `UiRoundButton` and the `glass` / `veil-tint` utilities | the Glass setting is a theme property; an app without it gets today's look (`color-mix(…, X 0%, Y)` is `Y`) |
+| Reduce Motion | the base's `ui.css` takes Libellus' `transition-property: none` rule (b5912df3) | a bug fix the layer predates; Bookretreats gets it too |
+| `afterMotion` / `addMover` / `moving` | into the base's `utils/motion.ts` (generic: "wait until nothing moves"; the `data-moving` attribute becomes part of the documented contract) | Libellus uses them in 4 files (`useBookFlight`, `stores/library`, `utils/viewTransition`, `pages/book/[key].vue`); leaving them in a Libellus `utils/motion.ts` would clash with the base's auto-import of the same file name until W6 |
 | `utils/cover.ts` | the split the README already prescribes: cloth/glow/thumbhash/`formatAuthors` to the base's `utils/cloth.ts`, source-specific fetching stays in Libellus | done in Bookretreats already |
-| `design/build.mjs` | one generator in the base, configured per app (`THEMES`, `DEFAULT_THEME`, output targets: web CSS, optional Swift) | the two copies already differ (theme naming, `tracking`, unitless `spring`, Swift keyword escaping); that drift is how tokens stop matching |
-| Copy in components | `ui.text` (`cancel`, `offline`, `etAl`, …) set by the app on locale change | kills the `useI18n()` coupling in 10 components |
+| `design/build.mjs` | one generator in the base (`bin`), configured per app: themes, default theme, a per-theme fallback (Libellus' `sepia` falls back to `light` where it has no value), an optional `prefers-color-scheme` theme, output targets (web CSS; Swift off, default-theme only, or light/dark `Themed`) | the two copies already differ (theme naming; Bookretreats' `letterSpacing` → `tracking`, the unitless `expressive` group with per-token `$type`, Swift keyword escaping; Libellus' sepia fallback, `prefers-color-scheme` block, inner `[data-theme='light']` room and themed Swift); that drift is how tokens stop matching. `--check` exists in both already |
+| Copy in components | `ui.text` (`cancel`, `offline`, `etAl`, …) set by the app on locale change | kills the `useI18n()` coupling in 9 components (`DateRow`'s `common.chooseDay` becomes its caller's `placeholder`) |
+| `UiField` and the native date input | the `input.wizard-date` normalisation moves into `UiField` for `type="date"`; no `variant` until a second presentation exists | the global CSS reaches into the base's `<input>`; it is a fix every app needs, not a per-app presentation |
 
-| `UiField`'s presentation (rule vs bordered label) | `variant` + label tokens | the presentation differs per app; today Bookretreats reaches into the layer's `<input>` with global CSS (`input.wizard-date`). A variant keeps the override inside the contract |
 ## 4. The wave
 
 Each step is one branch and one PR, in order. Definition of done per step: `pnpm build` passes,
@@ -258,44 +304,62 @@
 docs of both repos updated where behaviour changed.
 
 **W0 — Give the base a home.** Create the repo; move `web/layers/ui/` into it verbatim (its root
-stays its source directory, no `app/` folder), plus `design/build.mjs`, the four ui tests and the
-README with its variable list. No app changes. Tag `v0.1.0`.
+stays its source directory, no `app/` folder) with its history if possible (`git filter-repo`),
+plus `design/build.mjs` (as the `bin`, config-driven, `--check` kept), the five ui tests
+(`ui-layer`, `ui-motion`, `ui-keyboard`, `ui-hide-on-scroll`, `ui-haptics`; `ui-layer` split into
+the base's half and a `contract.json` the apps read), the README with its variable list,
+`package.json` with the export map (`"."` → `nuxt.config.ts`) and its two dependencies, CI (unit
+tests) and the release workflow (release-please; the npm publish step waits for the owner's
+scope/token). No app changes. Tag `v0.1.0`.
 
-**W1 — Trappist repoints (mechanical).** `extends: uiLayer()`, `@source`, `vite.optimizeDeps`,
-the `#ui` alias, delete `web/layers/ui/`, keep `tests/ui-layer.test.ts` running against the
-package. This step proves the consumption path with the app that is already on the base, before
-Libellus depends on it.
+**W1 — Trappist repoints (mechanical).** `extends: ['@fabkho/ui']` (until a publish exists:
+`github:fabkho/ui#v0.1.0`), `main.css`'s `@import` and `@source` repointed into the package,
+`vite.optimizeDeps.exclude`, the `#ui` alias in `vitest.config.ts`, the paths in
+`tests/motion.test.ts`, `tests/vite-deps.test.ts` and `tests/ui-layer.test.ts` (now against the
+package's `contract.json`), delete `web/layers/ui/` and the four ui tests that moved, and point
+`AGENTS.md`/docs at the package. The generator stays in `design/` until W2. This step proves the
+consumption path with the app that is already on the base, before Libellus depends on it.
 
-**W2 — Merge the drift in the base.** The table of §3: Libellus' `Pill`/`Segmented`/`RoundButton`
-work and its icons, the Glass variables into the contract (README + `ui-layer.test.ts`), the new
-components. Bump both apps and confirm screens in both themes. Tag `v1.0.0`.
+**W2 — Merge the drift in the base.** The table of §3: Libellus' glass variables (`RoundButton`,
+the `glass` and `veil-tint` utilities) into the contract as "with fallback" (README +
+`contract.json`), its Reduce Motion fix, `afterMotion`/`addMover`/`moving`, the four format icons,
+and `UiField`'s date-input fix. Bookretreats bumps and confirms screens in both themes, and its
+`design/` switches to the base's generator (`fabkho-ui tokens`). Tag `v1.0.0`.
 
 **W3 — Libellus adopts the base** (the README's "Changes against Libellus", plus what W2 found):
 set `ui.text` from i18n; the `utils/cover.ts` split; `SheetRestore` from `Sheet.vue`; the history
 state key `uiLayer` (`e2e/support.ts`); `router.options.ts` (its own `history` option goes, scroll
-behaviour stays); `main.css` → the base's `ui.css` + `@source` (keeping its fonts, its profile
-push transition and its `color-scheme` rules); `touch-active` from the base; delete
-`app/components/ui/` and the moved composables/utils; move the tests. Screens checked against
-today's Libellus in `light`, `dark` and `sepia`, with the a11y scan. The four domain components go
-with it in the same change: `BookLine`, `RatingInput`, `SearchPrompt`, `Stars` leave
-`components/ui/` for Libellus' own areas (`components/book/`, `components/reading/`) — one visit
-to the folder.
+behaviour stays); `main.css` → the base's `ui.css` + `@source` (keeping its fonts, its profile and
+author push transitions — `data-profile-transition` and `data-push-transition` — its
+`html[data-glass]` values, the iOS `-webkit-touch-callout` block if the base lacks it, and its
+`color-scheme` rules); `touch-active` from the base; `DateRow` callers pass `text`
+(`relativeDay`) and `placeholder` (`common.chooseDay`); the 28 files that import a moved module
+by `~/` path repointed; delete `app/components/ui/` and the moved composables/utils; move the
+tests; its `design/` onto the base's generator. Screens checked against today's Libellus in
+`light`, `dark` and `sepia`, with the a11y scan. The four domain components go with it in the same
+change: `BookLine`, `RatingInput`, `SearchPrompt`, `Stars` leave `components/ui/` for Libellus' own
+areas (`components/book/`, `components/reading/`) — one visit to the folder. `IconSegments` and
+`PressLink` stay in `components/ui/` until W5, so the folder empties there.
 
 **W4 — The overlay wave.** Everything that floats over a screen gets a wave of its own: the
 veil/scrim, `UiMenu` / `UiPopover` (anchored; outside-tap and system Back close it), the search
 palette shell (`UiSearchPalette`: input, veil, states, a plain loading default, results in a slot —
-both apps' palettes move onto it: `SearchOverlay`, `BookSearchPalette`), and the shared plumbing
-under `UiSheet` / `UiConfirm` (`useFocusTrap`, `useDismissable`, the `<dialog>` fallback for a
-plain modal). Any headless helper (Reka UI, `@floating-ui/dom`) is chosen here, widget by widget,
-under the rules in §2. Screens of both apps checked in every theme; the sheet e2e flows re-run.
+the palettes move onto it: Bookretreats' `wizard/BookSearchPalette.vue` and
+`wizard/ScreenSearchPalette.vue` in this wave, Libellus' `shell/SearchOverlay.vue` in the Libellus
+half, after W3), and the shared plumbing under `UiSheet` / `UiConfirm` (`useFocusTrap`,
+`useDismissable`, the `<dialog>` fallback for a plain modal). Any headless helper (Reka UI,
+`@floating-ui/dom`) is chosen here, widget by widget, under the rules in §2. Screens of both apps
+checked in every theme; the sheet e2e flows (`e2e/sheet.spec.ts` and every flow that opens a
+sheet) re-run.
 
 What menus and popovers are made of **today** (nothing shared): an action menu is a bottom sheet —
 trappist's "⋯" (`SafetyMenuButton.vue`, `aria-haspopup="dialog"`) opens the action sheet through
-`SafetyHost` onto `UiSheet`/`UiConfirm`, and Libellus' `Tally` and its tab bar do the same. The one
-anchored popover either app has is Libellus' reader `SelectionMenu.vue`: an ink bubble with a tail,
-`fixed`, placed by hand (`offsetWidth`/`offsetHeight` measured, centred on the words, flipped below
-when there is no room above, `role="menu"`). That placement math is the whole argument for W4: it
-exists once, hand-rolled, and every new menu would otherwise copy it.
+`SafetyHost` onto `UiSheet`/`UiConfirm`, and Libellus' `Tally` does the same (its tab bar's
+`aria-haspopup="dialog"` is the search palette). The one anchored popover either app has is
+Libellus' reader `SelectionMenu.vue`: an ink bubble with a tail, `fixed`, placed by hand
+(`offsetWidth`/`offsetHeight` measured, centred on the words, flipped below when there is no room
+above, `role="menu"`). That placement math is the argument for W4: it exists once, hand-rolled,
+and every new menu would otherwise copy it.
 
 **The sheet spike (W4), with the code to read.** Nuxt UI's `UDrawer` API is the checklist of knobs
 that matter — `handle`, `handle-only`, `modal`, `dismissible` + a `close:prevent` escape, `inset`,
@@ -306,21 +370,30 @@
 reference for snap resolution. Copy the math from those (MIT, attributed) into `UiSheet`; keep our
 API (`title`, `testid`, `action`, `actionDisabled`, `cancel`, `restore`), our tokens
 (`--duration-sheet`, `--ease-sheet`, `--size-grabber`), `useBackDismiss`, the global Reduce Motion
-rule and the z-order. The spike is judged against: the member sheet's medium/large detents, drag
-down to close, drag to extend, a grabber, a scrollable body that does not fight the drag, the open
-keyboard, system Back, and the existing sheet e2e flows. One bonus to settle there: Bookretreats
-already ships `vaul-vue` for the member sheet — if the copied physics land in `UiSheet`, that
-dependency and the layer README's "member sheet stays on vaul" exception both go away.
+rule and the z-order. The spike is judged against: the member sheet's medium/large detents
+(`member/detents.ts`, `MemberSheet.vue`), drag down to close, drag to extend, a grabber, a
+scrollable body that does not fight the drag, the open keyboard, system Back, and the existing
+sheet e2e flows (`e2e/sheet.spec.ts`: "a finger takes the sheet up to large, down to medium and
+away; the back button closes it as well"). One bonus to settle there: Bookretreats already ships
+`vaul-vue` 0.4.1 for the member sheet — if the copied physics land in `UiSheet`, that dependency
+and the layer README's "member sheet stays on vaul" exception both go away.
 
-**W5 — The last generics take their seats.** `IconSegments`, `PressLink`, `DateRow` into the base
-(role-named, slotted where domain content appears). Nothing else: the domain four already moved in
-W3, and `components/ui/` exists nowhere.
+**W4b — Chat.** `UiBubble`, `UiComposer`, `UiMessageRow` (§2) cut out of Bookretreats'
+`ChatMessage.vue` / `ChatComposer.vue` and the thread page; the app keeps every word, the data
+types, voice/photo/GIF content and the reactions' logic as slot content. No visible change; the
+chat e2e flows (`chat*.spec.ts`) re-run. Done before #152 starts.
 
+**W5 — The last generics take their seats.** `IconSegments` and `PressLink` into the base
+(role-named; `PressLink` without `useBookFlight`, the flight hooked on from Libellus). Nothing else:
+`DateRow` is in already, the domain four moved in W3, and `components/ui/` exists nowhere.
+
 **W6 — No auto-imports.** `imports: false` and `components: []` in all three codebases; every
 component, composable and util imported by name (the base's own files by relative path, apps
 through `@fabkho/ui/…`); `extends` and the `#ui` alias retire in favour of the export map — the
 layer's file scanning is what auto-imports were; all `Ui*` call sites
-(~280 in Bookretreats, ~570 in Libellus) and every store/composable use gain their import lines.
+(~360 in Bookretreats, ~540 in Libellus) and every store/composable use gain their import lines.
+Without `extends`, each app also installs what the layer brought by scanning: the two plugins, the
+router wiring, the `ui.text` defaults and their `AppConfig` type.
 Then knip (or fallow) runs on the base and both apps and what it reports unused is deleted or
 exported properly, and it joins CI as a gate. One mechanical wave, at the end, exactly so the
 earlier waves keep their diffs small.
@@ -331,21 +404,33 @@
 `AGENTS.md` files point at the base's README instead of `layers/ui` and say "no auto-imports";
 `docs/DESIGN.md` and `docs/MOTION.md` in both apps cross-link the base; issue #70 closes.
 
-W1–W2 are Bookretreats-side and small; W3 is the large one and belongs to Libellus (its e2e suite
-is the safety net). Nothing before W4 changes what a member sees — except where a fix already
-listed in the layer README travels with it (`barAfterScroll`, the avatar photo fade). W4 is the one
-wave that deliberately adds surface, and it is scoped by the overlay list above; W6 is the one
-mechanical wave, and it is last.
+W0–W2 are Bookretreats-side and small; W3 is the large one and belongs to Libellus (its e2e suite
+is the safety net). Nothing before W4 changes what a member sees — except where a fix travels with
+it: `barAfterScroll` and the avatar photo fade (the layer README's, reaching Libellus in W3) and
+Libellus' Reduce Motion fix (reaching Bookretreats in W2). W4 is the one wave that deliberately
+adds surface, and it is scoped by the overlay list above; W4b moves chat without a visible change;
+W6 is the one mechanical wave, and it is last.
 
+Who does what: W0, W1, W2, W4 (base + Bookretreats half), W4b, and the base's and Bookretreats'
+halves of W6/W7 are one worker on `fabkho/trappist` + `fabkho/ui`; W3, W4's Libellus half
+(`SearchOverlay`, `SelectionMenu`), W5 and Libellus' halves of W6/W7 are a second worker on
+`fabkho/libellus`, starting after W2's `v1.0.0`.
+
 ## 5. Risks and what holds them off
 
-- **Tailwind v4 does not scan `node_modules`** — the `@source` line (and the alias) must land in
-  the same PR as the repointing, or components come out unstyled. Same for the PWA precache.
-- **Vite dep optimisation** — trappist's `tests/vite-deps.test.ts` rule exists because a package
-  Vite finds late re-optimises mid-run; the base goes into `vite.optimizeDeps.include`.
+- **Tailwind v4 does not scan `node_modules`** (automatic detection skips git-ignored paths) —
+  the `@source` line must be repointed in the same PR as the move, or components come out
+  unstyled. (The PWA precache is not at risk: it globs the built `_nuxt` assets, wherever their
+  source came from.)
+- **Vite dep optimisation** — the base ships source and module-level state, so it goes into
+  `vite.optimizeDeps.exclude`, never `include` (a pre-bundled copy next to the source copy splits
+  `useBackDismiss`'s stack and the keyboard reader in two). Its one runtime dependency,
+  `thumbhash`, stays in `include`. `tests/vite-deps.test.ts` learns the exclusion.
+- **Layer resolution from npm** — c12 resolves `extends: ['@fabkho/ui']` through the package's
+  `"."` export; without `"." → nuxt.config.ts` it silently finds no layer. W1's build proves it.
 - **`router.options.ts` merging** — the base installs `listenForBack` + `keepsForeignLayers`;
   Libellus' own `history` option must go in the same change or Back behaviour doubles up.
-- **i18n severance** — 10 components; `ui.text` must be set before the first sheet opens, both in
+- **i18n severance** — 9 components; `ui.text` must be set before the first sheet opens, both in
   dev and after a locale switch.
 - **e2e identifiers** — the history state key (`libellusLayer` → `uiLayer`) and any test ids that
   a component renamed; Libellus' `e2e/support.ts` reads it.
@@ -353,7 +438,6 @@
   fine (they already do, in effect) as long as the contract test is green in both.
 - **No SSR in either app** — the base stays SPA-safe; nothing in it may assume a server.
 
-## 6. Decisions needed from the owner
 ## 6. Decisions taken, and what is still open
 
 Taken (2026-10-12):
@@ -363,10 +447,11 @@
    in development.
 2. **The base is generous, its names are not.** Controls, overlays (menu/popover, veil, palette
    shell) and shell layouts all live in it; app differences are theme values or additive props
-   (`UiField` `variant`), never a fork. Names carry no domain words — `UiSearchPalette`, never
+   (`UiCover` `kind`, `UiConfirm` `tone`), never a fork. Names carry no domain words — `UiSearchPalette`, never
    `UiBookSearchPalette` — and domain content arrives in slots over a default that stands alone.
    A third app is the test.
-3. **The dependency cap**: Vue + Nuxt only; copy through props, slots and `ui.text`; no i18n,
+3. **The dependency cap**: Vue + Nuxt only (plus `thumbhash` for the cover placeholder and
+   `style-dictionary` for the generator `bin`); copy through props, slots and `ui.text`; no i18n,
    Pinia or Supabase in the base; no `~/` imports.
 4. **No component framework as the base; headless plumbing per widget.** Modals stay hand-rolled /
    native `<dialog>`; menu, popover and tooltip may be backed by Reka UI or `@floating-ui/dom`
@@ -375,7 +460,12 @@
 6. **The name: `@fabkho/ui`** (repo `fabkho/ui`), and no theme words in any name.
 7. **No auto-imports anywhere**, explicit imports + knip/fallow as a CI gate (W6, last).
 8. **The screenshot catalogue: later (W7)** — the base's visual release gate once both apps are on.
-9. **The chat UI joins the base** (`UiBubble`, `UiComposer`, `UiMessageRow`) — the foundation
-   #152 (buddy reads) needs; the base lands before that feature starts.
+9. **The chat UI joins the base** (`UiBubble`, `UiComposer`, `UiMessageRow`, wave W4b) — the
+   foundation #152 (buddy reads) needs; the base lands before that feature starts.
 
-Nothing is open.
+Open (owner):
+
+- The `@fabkho` npm scope and the publish credential (token or trusted publishing) for the release
+  workflow; until then apps pin `github:fabkho/ui#vX.Y.Z`.
+- Confirm W4b's place (after W4, before #152) and that `UiMessageRow` is one message in a thread
+  (not a row of the conversation list).
```
