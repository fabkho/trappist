# Plan (independent): one shared UI base for Bookretreats and Libellus

Status: proposal, not decided. Written 2026-10-19 without reading the other plan (see [Independence](#9-independence)).
Scope: a plan only. No code, no repo, no package, no issue was created for it.

Names used here:

- **Trappist** = this repo, the app members know as **Bookretreats**.
- **Libellus** = `fabkho/libellus` (its display name is now BetterReads, commit `2cf85f34`; the repo name stays).
- **the base** = the shared UI package this plan proposes. Working name `ui-base` (repo `fabkho/ui-base`, npm
  `@fabkho/ui-base`). The name is an open question (§6.2).
- `trappist:` and `libellus:` prefix paths. Libellus paths are from `origin/main` at `13c514d7`.

---

## 0. Summary (decision-ready)

| Question | Answer |
|---|---|
| What exists today? | Trappist has an in-repo Nuxt layer `web/layers/ui` (~5,600 lines: 31 `Ui*` components, 9 composables, 7 utils, 3 plugins). It is a port of Libellus' `components/ui` made on 2026-10-07. Libellus still has its own copy. |
| Is there drift? | Yes, both ways. In the 12 days since the port, 87 Libellus commits touched `components/ui`, `composables` and the shared utils/CSS; Trappist added iOS keyboard fixes, new props and 5 new components. Same file, different behaviour: `UiSheet`, `UiConfirm`, `useKeyboardInset`, `UiCover`, `UiIcon`, `UiTextArea`, `useModalLayer`. |
| Recommended vehicle | **A Nuxt layer in its own public repo, published to npm, consumed with `extends` and a pinned version.** Local work against a checkout via one env var (Libellus' Regal pattern). |
| Start from which code? | From Trappist's layer (already free of app imports and `useI18n`, has a contract test). Libellus' newer fixes are merged in, additively. |
| Waves | **4 waves of work**, ~21 PRs (+ bump PRs): 0 vehicle, 1 drift merge, 2 Libellus adopts, 3 chat kit. Wave 4 = the features (where they plug in), wave 5 = later candidates. |
| Critical path to "group chats and buddy reads can start" | 0.1 → 0.2 → 0.3 → 2.1 → 3.1 → 3.2 → 3.3 → 3.4. About **8 PRs, ~8–11 working days**. Waves 1 and 2.2–2.7 run beside it. |
| Total effort | ~21 PRs + bump PRs, **~18–26 working days** for one person with agents. |
| Top risks | (1) Libellus' sheet/keyboard swap regresses iOS behaviour. (2) Two-repo release friction makes people fork again. (3) Libellus has no realtime today (`@supabase/realtime-js` is stubbed), buddy reads need it. |

---

## 1. Inventory (with evidence)

### 1.1 The shape of each repo

| | Trappist | Libellus |
|---|---|---|
| App | `web/`, Nuxt ^4.5.2, `ssr: false`, Pinia, Tailwind v4, PWA | `web/`, Nuxt ^4.6.1, `ssr: false`, Pinia, Tailwind v4, PWA |
| Shared UI today | `web/layers/ui/` (auto-picked Nuxt layer, alias `#ui`) | `web/app/components/ui/` + parts of `composables/`, `utils/`, `assets/css/main.css` |
| Other layers | none | `fabkho/regal` (3D shelf), pulled by giget with `GIGET_AUTH`, or a local checkout via `REGAL_LAYER` (`libellus:web/regal.config.ts`) |
| Copy / i18n | German only, `web/app/copy/*.ts` (23 modules), no i18n module | `@nuxtjs/i18n` ^10.6, `web/i18n/locales/{en,de}.json` (~2,070 lines each), i18n-kit tooling |
| Themes | `papier`, `blau` (default) | `light`, `dark` (+ `sepia` in tokens), `null` = follow device |
| Tokens | `design/tokens.json` → `design/build.mjs` → `tokens.generated.css` (+ Swift) | same pipeline; `build.mjs` differs by ~275 diff lines (theme list, Swift per theme) |
| Fonts | Geist, Geist Mono, Newsreader (Fontsource) | same families, fewer weights |
| Dialog libraries | `vaul-vue` 0.4.1, only in `member/MemberSheet.vue` | none |
| Repo visibility / CI pool | private repo; account pool of 3,000 min/month (`docs/CI.md`) | public repo (free Actions minutes) |
| Realtime | one private channel per member (`trappist:web/app/data/realtime.ts`) | **none**: `@supabase/realtime-js` aliased to a stub (`libellus:web/nuxt.config.ts`, `app/data/realtimeStub.ts`) |

### 1.2 Components

Legend: **=** identical, **~** small drift, **≠** large drift, **T** Trappist only, **L** Libellus only.

| Component | State | Evidence / concrete drift |
|---|---|---|
| `UiProgress`, `UiReveal`, `UiSwitch`, `UiSwitchRow`, `UiTopBar` | = | 0 diff lines. |
| `UiButton` | ~ | layer reads `useUiText().offline`; Libellus `useI18n()`. |
| `UiRoundButton` | ~ | Libellus reads `--glass-solid` / `--glass-scale` (Glass setting, `3e68a270`); layer does not. |
| `UiField` | ~ | layer adds `hint` (described-by). |
| `UiListMotion` | ~ | Libellus adds `still` (no move animation); layer lacks it. |
| `UiRow` / `UiRowGroup` | ~ | layer: `as="a"`, `lead` slot; `RowGroup as="ul"`. |
| `UiPill` | ~ | layer: `radio` (`role=radio`, `aria-checked`), press scale. |
| `UiSegmented` | ~ | layer: `disabled`, no option chosen, per-option `testid`; Libellus: `option` slot with `selected`. |
| `UiTextArea` | ≠ | Libellus has a `footer` slot (in a `UiReveal`); layer dropped it. |
| `UiDateRow` | ≠ | Libellus: `useI18n` + `useDays().relativeDay`; layer: `text`, `icon`, `placeholder` props. |
| `UiEmptyState` | ~ | layer: `art` slot. |
| `UiAmbient` | ~ | layer: `pool`, `strength`; Libellus: `useId()` grain. |
| `UiAvatar` | ≠ | layer: `size` xs–xl, `solid`, `lazy`, `fallback` URL + event. Libellus: `initials`, `photo` only. |
| `UiConfirm` | ≠ | same props both sides (both have `tone`, `error`, `offline`, `alternative`); layer adds a default slot and **keyboard handling** (`pin`, lift, room). |
| `UiSheet` | ≠ | layer: `cancel={false}`, `pointer-events-auto` over vaul, iOS 26 accessory-bar fill (`data-keyboard`), drag inside scrolled content (`useSheetTouch`). Libellus: `deferFocus` (field takes focus after the rise, `utils/sheetFocus.ts`, `c497cb5b`, `1a2c9d26`), `useI18n`. |
| `UiCover` | ≠ | layer: `kind` book/screen, `size xxs`, `fallbacks`. Libellus: srcset, thumbhash decode once (`0157deb4`, `d52d40d2`, …). |
| `UiIcon` | ≠ | inline SVG switch in both. Layer 83 names, Libellus 55, overlap 49. Layer-only: 34 (`chat`, `send`, `reply`, `mic`, `orga`, `paw`, …). Libellus-only: `share`, `leading0–3`, `margins0–3`. |
| `UiCheckbox`, `UiSkeleton`, `UiTabBar`, `UiSearchPalette`, `UiMediaViewer` | T | added for Bookretreats. Libellus' `shell/TabBar.vue` (174 lines) and `shell/SearchOverlay.vue` (679 lines) are app-coupled versions. |
| `UiClampText`, `UiIconSegments`, `UiSeeAll` | L | generic; candidates for the base. (`ClampText` uses `t('review.more')`, needs a prop.) |
| `UiBookLine`, `UiLitCard`, `UiStars`, `UiRatingInput`, `UiSearchPrompt`, `UiPressLink` | L | book or app domain (`useBook`, rating copy, search store). Stay in Libellus. |

### 1.3 Composables, utils, plugins, CSS

| Piece | State | Drift |
|---|---|---|
| `useArrival`, `useHideOnScroll`, `utils/haptics`, `plugins/touch-active` | = | import paths only. |
| `useBackDismiss` | ~ | history key `uiLayer` vs `libellusLayer` (Libellus e2e reads it). |
| `useModalLayer` | ~ | Libellus dims the Android status bar with the scrim (`utils/statusBarDim.ts`, `fad65706`); layer lacks it. |
| `useSwipeDown` | ≠ | layer: touch path via `useSheetTouch` + `utils/sheetDrag.ts`, `dismiss(distance)`. Libellus: pointer only, drag in content only from `scrollTop` 0. |
| `useKeyboardInset` / `utils/keyboard.ts` | ≠ | layer: `useKeyboardViewport(active, { pin })`, `MIN_KEYBOARD_HEIGHT`, iOS 26 `clientHeight` fix, `pinHold`, stranded viewport. Libellus: `useKeyboardInset(active)` only. |
| `utils/motion.ts` | ~ | Libellus adds `progressAt()` (`6ec4b80a`). |
| `utils/hideOnScroll.ts` | ~ | layer: `MIN_END_PX` (tab bar stays on short pages); Libellus: its own "stays a bit longer" (`80b2c791`). Two fixes for one bug. |
| `useSheetTouch`, `usePaletteKeyboard`, `useUiText`, `utils/cloth.ts`, `utils/flip.ts`, `utils/sheetDrag.ts` | T | |
| `plugins/no-focus-zoom`, `plugins/stranded-viewport` | T | iOS fixes. |
| `router.options.ts` | T | layer installs `listenForBack` + `keepsForeignLayers`; Libellus does it in its app router options. |
| CSS | ≠ | `trappist:web/layers/ui/assets/css/ui.css` (300 lines) vs `libellus:web/app/assets/css/main.css` (504 lines). Safe-area variables identical; Libellus has newer utilities (`tiny-action`, target sizes). |

### 1.4 Duplicated outside the UI folder

| Trappist | Libellus | Generic? | Drift example |
|---|---|---|---|
| `components/CodeInput.vue` | same | yes | comments only. |
| `utils/idle.ts` (`afterIdle`) | `utils/idle.ts` (`onIdle`) | yes | different names, defaults (2000/500 vs 3000/1200). |
| `utils/appUpdate.ts`, `stores/appUpdate.ts`, `plugins/app-update.client.ts` | same | yes | Trappist adds install/activate waits and reload retry; `dialogOpen` vs `modalOpen`. |
| `utils/theme.ts`, `stores/theme.ts` | same | model differs | fixed theme list vs device-following preference. |
| `composables/useCrop.ts` | `composables/useCrop.ts` + `utils/crop.ts` | yes | different exports (`rescale`, `ZOOM_STEP` only in Libellus). |
| `utils/whatsNew.ts`, `useWhatsNew.ts` | `utils/changelog.ts`, `useWhatsNew.ts` | mostly | same rule, different keys and API. |
| `utils/bootRecovery.ts` | — | yes | Trappist hotfix 1.19.1 only. |
| `components/orga/Confirm.vue`, `orga/Row.vue` | (`UiConfirm`, `UiRow`) | — | Trappist keeps two in-app look-alikes of layer components. |
| `member/MemberAvatar.vue` | `friends/Avatar.vue` | wrapper | both wrap `UiAvatar` with domain rules. |
| `member/MemberSheet.vue` (vaul, 581 lines) | `friends/MemberSheet.vue` (`UiSheet`, 123 lines) | no | two sheet engines for the same idea. |

These are **not** on the critical path. They go into the base later, one by one, only when both apps use the piece unchanged (§4, wave 5 list).

### 1.5 Overlays, sheets, palettes

| Kind | Trappist | Libellus |
|---|---|---|
| Bottom sheet | `UiSheet` (14 app files) + vaul member sheet (`z-35/36`) | `UiSheet` (own copy) everywhere |
| Dialog | `UiConfirm`, plus `orga/Confirm.vue` | `UiConfirm` |
| Search palette | `UiSearchPalette` (layer) | `shell/SearchOverlay.vue` (morph out of the tab bar, `usePaletteRoom`) |
| Full-screen media | `UiMediaViewer`, `chat/ChatMediaViewer.vue` | none |
| System Back closes top layer | layer `router.options.ts` | app `router.options.ts` |

### 1.6 Tests that guard UI today

| Repo | Vitest | Playwright (release only) |
|---|---|---|
| Trappist | `tests/ui-layer.test.ts` (contract: no app imports, every CSS variable defined), `ui-keyboard`, `ui-flip`, `ui-hide-on-scroll`, `ui-haptics`, `ui-motion`, `motion`, `sheet-drag`, `sheet-scrim`, `theme`, `vite-deps` | `sheet`, `palette`, `shell`, `chat`, `chat-media`, `chat-voice`, `chat-voice-record`, … (18 flows) |
| Libellus | `keyboard`, `motion`, `sheet-focus`, `stats-sheet`, `theme`, `i18n-parity`, `i18n-runtime-only` | `sheet-focus`, `sheet-backdrop`, `rate-from-sheet`, `language`, `i18n/german-pass`, … (29 specs, sharded) |

### 1.7 Chat: what exists, and what the two features need

**Trappist has a full 1:1 chat. Libellus has no chat, no comments, no messages table.** Its only social
interaction is a heart (`friends/LikeButton.vue`, `likes` table).

Trappist chat today:

| Layer | Files | Shareable? |
|---|---|---|
| Schema | `supabase/migrations/20261110120000_conversations.sql`: `conversations.connection_id unique` (1:1 by construction), `messages` (`kind`, `client_id`, `read_at`, `reply_to`, media columns); `message_reactions` (one per member) | no (app schema) |
| Store | `web/app/stores/chat.ts` (1,426 lines): thread state, localStorage outbox, optimistic send, retry, uploads, reactions, `markRead`, `catchUp`, `loadOlder` | the **outbox pattern** yes; the store no |
| Repositories | `web/app/data/chat.ts` (608), `chatVoice.ts`, `klipy.ts` (GIFs) | no / partly |
| Pure logic | `components/chat/timeline.ts` (day separators, runs, tails), `components/chat/reply.ts` (swipe-to-reply math, iOS back-edge excluded) | **yes** |
| Bubble | `chat/ChatMessage.vue` (~810 lines): mine/hers, tails, long-press reactions + time, swipe to reply, pending, tap to retry, "Gelesen" | **shell yes**, content parts per app |
| Composer | `chat/ChatComposer.vue` (510): auto-grow field, send, chips (photo, GIF, phone, voice) that fold on focus, `comment` mode for the Feed | **yes** without the phone chip |
| Other parts | `ChatQuote`, `ChatVoiceBubble`, `ChatMediaViewer`, `ChatGifPicker`, `ReactionBar.vue` (chat + Feed), `useVoiceRecorder`, `useVoicePlayer` | yes (GIF picker needs a provider prop) |
| Domain parts | `ChatPhoneCard`, `ChatPhoneSheet`, system messages (`connected`, `host_opened`), `copy/chat.ts` | no |
| Screen | `pages/friends/[id].vue` (1,161 lines): fixed screen on the keyboard (`useKeyboardViewport(() => true, { pin: true })`), drag closes the keyboard, accessory-bar fill (`::after`) | the **thread frame** yes |
| Tests | Vitest `chat*.test.ts` (8 files, incl. `chat-timeline`, `chat-reply`); e2e `chat`, `chat-media`, `chat-voice`, `chat-voice-record` | the pure tests move with the code |

What the features need from a shared chat UI:

| Part | Today | Group chat (Trappist) | Buddy read (Libellus) |
|---|---|---|---|
| Thread frame on the keyboard (iOS pin, drag dismiss, load older at top, stick to bottom) | Trappist page | needed | needed |
| Bubble with runs, tails, pending, retry | `ChatMessage` | needed + **sender name/face per run** | same |
| Day separators | `timeline.ts` | needed | needed |
| **Unread marker** ("new since you left") | none (only "Gelesen") | needed (per-member read cursor) | needed |
| Reply quote, swipe to reply | `ChatQuote`, `reply.ts` | needed | needed |
| Reactions | `ReactionBar` (emoji list fixed in app) | needed + who reacted | needed (emoji set may differ: prop) |
| Composer | `ChatComposer` | needed (no phone chip) | needed (text first; media later) |
| Member strip / "seen by" faces | none (Libellus `friends/AlsoAvatars.vue` is close) | needed | needed |
| **Spoiler veil** (hidden until you reached section N) | none | no | **needed** |
| Section switcher (which part of the book) | `UiSegmented` / `UiPill` exist | no | needed |
| Voice, photo, GIF | Trappist | nice | later |
| Typing indicator | none | optional | optional |
| Outbox + retry | Trappist store | needed | needed |
| Realtime | per-member channel | needed (fan-out to members) | **needed, does not exist** |

### 1.8 What must stay app-specific

- Copy and languages (German modules vs `@nuxtjs/i18n` en/de).
- Token **values**, theme names, theme switching rules (`utils/theme.ts`), fonts and weights, the app's boot scripts.
- Stores, repositories, Supabase calls, RLS, realtime wiring, push.
- Domain components: Trappist `member/*`, `orga/*`, `map/*`, `feed/*`, chat phone share; Libellus `book/*`,
  `reader/*`, `shelf/*`, `UiStars`, `UiRatingInput`, `UiLitCard`, `UiBookLine`, Regal.
- The app shells: tab sets (`ShellTabBar.vue`, `shell/TabBar.vue`), Libellus' search morph, page transitions.
- Domain icons (`orga`, `paw`, `ticket`, `cake`, `leading*`, `margins*`): provided by the app (§3.5).

---

## 2. Options for the vehicle

Five options. All assume the shared code is a **Nuxt layer** (components, composables, utils, plugins,
`app.config`, CSS), because both apps are Nuxt 4 and Trappist already runs this exact layer in-repo.

### Option A — Copy with sync (today's state, plus a check)

Each app keeps a copy in `web/layers/ui`. A script copies from a canonical source; a CI test fails when the
copy's hash differs from the pinned source.

| | |
|---|---|
| Pros | No new infra. Cloudflare Pages unchanged. Local edits are instant. |
| Cons | Drift is proven: 87 Libellus commits on the shared paths in 12 days, while Trappist fixed the same bugs differently (`hideOnScroll`). The check only works if someone runs the sync. Agents edit the copy in place. |
| Cost | Setup S. Per change: copy + PR in each repo. |
| Release / versioning | None (a hash or date). |
| Local dev loop | Fast, but edits land in the wrong place. |
| CI | A hash test in both apps. |
| Risk | High: this is how drift happened. |

### Option B — git subtree (vendored, but with history)

The base lives in its own repo; each app pulls it into `web/layers/ui` with `git subtree pull --squash`
at a tag. Fixes made in an app go back with `git subtree push`.

| | |
|---|---|
| Pros | No build-time fetch, no registry, no tokens. Nuxt picks `layers/` up by itself. Works offline. |
| Cons | Subtree commands are error-prone (squash merges, conflicts on pull). Still easy to edit the vendored copy and forget to push. Big diffs in app PRs on every pull. Agents in worktrees handle subtree poorly. |
| Cost | Setup S. Per change: subtree push + pull in each app (M friction). |
| Release / versioning | Tags in the base repo; the app's version is "last subtree pull". |
| Local dev loop | Edit in the app, push back later. |
| CI | A test that `web/layers/ui` equals the tag (hash), else it is a fork. |
| Risk | Medium–high (silent forks). |

### Option C — git-hosted layer via giget (Libellus' Regal pattern)

`extends: ['github:fabkho/ui-base#v0.3.0']`. Nuxt (c12/giget) downloads the tag at build. A local checkout
via an env var (`UI_BASE_LAYER=/path`), exactly like `REGAL_LAYER` in `libellus:web/regal.config.ts`.

| | |
|---|---|
| Pros | Precedent in Libellus (works on Cloudflare Pages and CI). No registry. Tag pins the version. |
| Cons | Download on every build and `nuxt prepare` (GitHub availability, rate limits). No lockfile/integrity for the layer. Its deps (`thumbhash`) need c12's install step (Regal needed `ignoreWorkspace: false` to make pnpm accept it). Downloaded into a cache folder, so Tailwind `@source` paths and IDE types are awkward. Renovate cannot bump it. Private repo needs `GIGET_AUTH` in both Pages projects and CI. |
| Cost | Setup S–M. Per change: tag + edit one string in each app. |
| Release / versioning | git tags (release-please in the base). |
| Local dev loop | Env var to a checkout; HMR works (Regal does it). |
| CI | Base: its own. Apps: unchanged, plus token if private. |
| Risk | Medium (build-time network, cache surprises). |

### Option D — npm-published layer (recommended)

The base is a normal package (`@fabkho/ui-base`) whose root is a Nuxt layer. Apps add it to
`web/package.json` and `extends: ['@fabkho/ui-base']`. Local work: the same env var as C, pointing
`extends` at a checkout instead of the package (Regal pattern, no `pnpm link` needed).

| | |
|---|---|
| Pros | Lockfile pins the exact version with an integrity hash. Normal `node_modules` path: Tailwind `@source`, CSS `@import`, IDE types, `vite.optimizeDeps` all work as for any package. Dependencies declared normally (`thumbhash`; `vue`, `nuxt`, `vue-router` as peers). Renovate/Dependabot can open bump PRs. No network at build beyond `pnpm install`. Cloudflare Pages unchanged if public. |
| Cons | A publish step (release-please + `npm publish`). Each change = release + bump PR per app. Public npm makes the code public (Libellus' copy already is public on GitHub). Private would need GitHub Packages + `NPM_TOKEN` in both Pages projects and both CIs. |
| Cost | Setup M (repo, CI, release, npm). Per change: base PR → release PR → bump PR per app (can be batched). |
| Release / versioning | semver, release-please changelog, npm provenance. `0.x` until Libellus is on it, then `1.0`. Prereleases (`0.5.0-chat.1`) for big features. |
| Local dev loop | `UI_BASE_LAYER=../../ui-base pnpm dev` in either app: HMR on the base's files. A `playground/` app in the base with both apps' token sets for work without an app. |
| CI | Base (public, free minutes): unit tests, contract test, playground build. Apps: the existing `check` job on the bump PR (Trappist 3 billed minutes). E2E only at app release, as today. |
| Risk | Low–medium (release friction, §6). |

### Option E — Monorepo (both apps and the base in one repo)

`apps/trappist`, `apps/libellus`, `packages/ui-base`, one pnpm workspace.

| | |
|---|---|
| Pros | One PR changes the base and both apps (atomic). No versions, no publish. |
| Cons | Merges two repos with different visibility (Libellus public, Trappist private), two Supabase projects, two release-please setups, two Pages projects, two CI designs, Libellus' Regal layer, issue/PR history. Trappist CI would run on Libellus changes unless every path filter is rewritten (CI pool!). Every base change can break the other app at once. |
| Cost | Setup L–XL (weeks). Per change: lowest. |
| Release / versioning | None for the base; apps release separately via path-scoped release-please. |
| Local dev loop | Best. |
| CI | Must be rebuilt for path scoping; risk of burning the private pool. |
| Risk | High (migration itself; visibility). |

### Other ideas looked at and dropped

- **Nuxt module instead of a layer**: a module can add components and CSS, but a layer gives auto-imports,
  `app.config` and `router.options` for free. A layer is the simpler fit; the package may still ship a tiny
  module later if needed.
- **Git submodule**: same as B with worse ergonomics, and Cloudflare Pages and Orca worktrees need extra care.
- **Libellus as the source** (Trappist extends Libellus' repo): mixes app and base; Libellus' components import
  `~/utils` and `useI18n`, so they are not portable.

### Comparison

| | A copy | B subtree | C giget | **D npm** | E monorepo |
|---|---|---|---|---|---|
| Stops drift | ✗ | ~ | ✓ | ✓ | ✓ |
| Exact pinning | ✗ | ~ | ~ (tag) | ✓ (lockfile) | n/a |
| Build needs network/token | no | no | yes | install only | no |
| Per-change friction | high | high | medium | medium | low |
| Setup cost | S | S | S–M | M | L–XL |
| Fits two visibilities | ✓ | ✓ | ✓ | ✓ | ✗ |
| Fits Trappist CI pool | ✓ | ✓ | ✓ | ✓ | risky |

**Recommendation: D.** It is the only option that pins exactly, keeps both repos as they are, and keeps the
normal package paths that Tailwind v4, Vite and types expect. Its one real cost, release friction, is reduced
with the env-var link, the playground, prereleases for the chat work, and batched bumps. C is the fallback if
the owner does not want to publish to npm at all (it reuses the Regal code path).

---

## 3. API and theming contract

The base keeps the contract that Trappist's layer already enforces (`tests/ui-layer.test.ts`) and makes it
explicit for two apps.

### 3.1 What the base may and may not do

| Rule | Check |
|---|---|
| Imports nothing from an app: no `~/`, `@/`, stores, Supabase, copy. | base contract test (grep) |
| No `useI18n`, no `$t`. Words come from props, slots, or `ui.text` in app config. | base contract test |
| Reads design values only as CSS variables / Tailwind theme names listed in `contract.json`. | base exports `contract.json`; **each app** has a test that its generated tokens define every variable in it |
| Never knows a theme name. Themes are `html[data-theme=…]` in the app's generated CSS. | grep for `data-theme` in the base |
| No domain nouns in public names (book, member, friend, orga, connection, shelf). Exception: `UiCover` (a 2:3 cover is used by both apps). | review rule + lint list |
| No Reka, no vaul, no realtime, no network. | `package.json` deps allowlist test |
| Base components import their siblings **explicitly** (`import UiSheet from './Sheet.vue'`), not by auto-import. | contract test |

The last rule matters during migration: an app component with the same name (`UiSheet` in Libellus) overrides
the base's for the app. Explicit imports keep the base's own components using the base's own parts.

### 3.2 Themes and tokens

- **Names are shared, values are per app.** The base lists the variables it reads (today ~120 names:
  colours `surface`…`cloth6`, elevation, opacity, blur, spacing, radius, size, stroke, type styles, motion).
  Each app's `design/tokens.json` defines them for each of its themes.
- **Theme knobs are tokens, not props.** Example: Libellus' Glass setting becomes `--glass-solid` /
  `--glass-scale` in the contract, with a default each app can set; the cover's glow is `--opacity-glow`
  (already so). A component never gets a `theme` prop.
- **Generator**: each app keeps its own `design/build.mjs` (theme lists differ, Swift output differs).
  Optional later: the base ships the generator as a script both use. Not needed for the critical path.
- **Fonts**: the base uses `--font-sans`, `--font-mono`, `--font-serif` only. The app loads the files.

### 3.3 Copy and languages

- Small fixed words the base says itself: `ui.text.*` in app config (`cancel`, `offline`, `etAl`; grows with
  the chat: `retry`, `sending`, `unread`, `today`, `yesterday`, `reply`, …).
  - Trappist sets them once in `app.config.ts` (German).
  - Libellus sets them from its i18n messages with `updateAppConfig` on locale change (one plugin).
    Its `i18n-parity` test gets the `ui.text` keys added, so a missing word fails in CI.
- Everything else is a prop or a slot (titles, labels, empty-state sentences).
- Dates and times: the base takes **formatted strings** (`UiDateRow text=…`, chat day labels) or a formatter
  function prop. It never formats in a language itself.

### 3.4 Props vs slots

| Use a **prop** for | Use a **slot** for |
|---|---|
| state and behaviour (`open`, `busy`, `tone`, `size`, `disabled`) | content an app shapes (`art`, `lead`, `trailing`, `footer`) |
| short words (`title`, `action`, `label`) | domain content inside a generic frame (a phone card in a bubble, a book line in a message) |
| test id (`testid`, children get `<testid>.<part>`) | per-item rendering in lists (`#message="{ item }"`) |

Chat parts follow the same split: the base owns the frame, layout, gestures and states; the app renders the
message body for its own kinds (`phone_share`, `system`, a book quote) through slots.

### 3.5 Icons

- The base keeps generic icons (navigation, actions, chat: `send`, `reply`, `mic`, `play`, `pause`, `share`, …).
- Domain icons (`orga`, `paw`, `ticket`, `cake`, `leading*`, `margins*`) move to the app.
- Extension point: `app.config.ui.icons` = `{ name: '<svg inner markup on the 24 grid>' }`; `UiIcon` draws a base
  icon or an app icon by name. `IconName` stays typed: the base exports `BaseIconName`, the app widens it
  with a type augmentation.

### 3.6 Naming

- Components `Ui*` (both apps already use it). Composables `use*`. Utils exported by name.
- An app's own components never use the `Ui` prefix (Libellus' book-domain `UiStars`, `UiRatingInput`, … get an
  area name, e.g. `BookStars`, in wave 2.7). Then `Ui*` always means "from the base".
- Chat parts: `UiChatThread`, `UiChatBubble`, `UiChatComposer`, `UiChatQuote`, `UiChatDay`, `UiChatUnread`,
  `UiReactionBar`, `UiVoiceBubble`, `UiAvatarStack`, `UiVeil`. Pure helpers: `chatTimeline`, `replySwipe`,
  `createOutbox`.
- Test ids: the caller passes `testid`; the base names children `<testid>.<part>`. Existing ids must not change
  (Trappist e2e and Libellus e2e read them).
- History state key `uiLayer` (Libellus' e2e support switches from `libellusLayer` in wave 2.3).

### 3.7 Breaking-change policy

| Phase | Rule |
|---|---|
| `0.x` (waves 0–2) | A breaking change is a **minor** bump, listed under "Breaking" in the changelog with the one-line migration. Allowed only if the PR also lists the bump PRs it needs in both apps. |
| `1.0+` (after wave 2) | Breaking = **major**. First a minor that adds the new API and keeps the old one with a dev-only `console.warn`. The old API goes in the next major. |
| Always | Additive by default (new optional prop, new slot, new token with a default). Never rename a prop, slot, event, test id or CSS variable without the deprecation step. An app is never more than one major behind. |
| Behaviour changes | A visible behaviour change (gesture thresholds, focus timing, motion) counts as a minor with a note, even without API change, because it can break e2e. |

---

## 4. Migration plan

Sizes: **S** ≤ ½ day, **M** ~1 day, **L** 2–3 days (one person with agents, including review).
"Guard" = what must be green before merge. E2E flows run at each app's release as today; no new e2e spec
files are planned (rule in `AGENTS.md`). ★ = critical path.

### Wave 0 — the vehicle, with no change for members

| # | Repo | PR | Size | Guard | Rollback |
|---|---|---|---|---|---|
| ★0.1 | base (new) | Create `fabkho/ui-base` from `web/layers/ui` with `git subtree split` (keeps its 43 commits). Add `package.json` (peers: `nuxt ^4.5`, `vue ^3.5`, `vue-router`; dep: `thumbhash`), `contract.json`, the moved Vitest files (`ui-keyboard`, `ui-flip`, `ui-hide-on-scroll`, `ui-haptics`, `ui-motion`, `sheet-drag`, contract test), a `playground/` with Trappist's two themes, CI, release-please, npm publish. Release `0.1.0` = today's code. | M | base CI green; playground builds | delete the repo; nothing uses it yet |
| ★0.2 | Trappist | **Spike + switch**: `extends: ['@fabkho/ui-base']` + `UI_BASE_LAYER` override; remove `web/layers/ui`; `main.css` imports the base CSS from the package; `ui-layer.test.ts` reads `contract.json`; `vite.optimizeDeps` updated. Verify: `#ui` alias, `router.options` hook, Tailwind `@source`, auto-import names, the Cloudflare Pages build. | S–M | `pnpm build`, `test:unit`, `test:stack`; owner runs `sheet`, `palette`, `chat`, `shell` flows once by hand (needs owner OK, §6.2) | revert the PR: the in-repo layer comes back |
| ★0.3 | Trappist | Pin `vue` (today `latest`) to the range the base declares. | S | `check` | revert |

Spike exit criteria for 0.2 (if one fails, fall back to option C for that point and note it): the app builds
on Cloudflare Pages without tokens; HMR on a base file works with `UI_BASE_LAYER`; an app component with the
same name overrides the base's; the base's `router.options.ts` is still installed before the router's.

### Wave 1 — merge the drift into the base (Trappist bumps; off the critical path)

All additive. Each PR = one base PR + one Trappist bump PR (bumps can be batched).

| # | PR (in the base) | Size | Guard |
|---|---|---|---|
| 1.1 | `UiSheet` `deferFocus` + `utils/sheetFocus.ts` (Libellus `c497cb5b`, `1a2c9d26`), keep `cancel`, accessory-bar fill, touch drag. Port Libellus' `sheet-focus.test.ts`. | M | base Vitest; Trappist `sheet` flow at release |
| 1.2 | `useModalLayer` + `utils/statusBarDim.ts` (Android status bar dim). | S | Vitest (Libellus' `status-bar-dim.test.ts` moved) |
| 1.3 | Small props: `UiTextArea footer`, `UiListMotion still`, `UiSegmented option` slot, `motion.progressAt`, Glass tokens `--glass-solid` / `--glass-scale` with defaults. | M | base Vitest + contract test; Trappist tokens define the new vars |
| 1.4 | One rule for the tab bar on short pages (merge `MIN_END_PX` and Libellus `80b2c791`). | S | `ui-hide-on-scroll.test.ts` |
| 1.5 | Icons: union of both sets; `app.config.ui.icons` extension point; Trappist's domain icons move to its `app.config`. | M | Vitest snapshot of the `IconName` list; Trappist build |
| 1.6 | Generic Libellus parts: `UiClampText` (words as props), `UiIconSegments`, `UiSeeAll`. | S | Vitest |

### Wave 2 — Libellus adopts the base

The trick: **Libellus' own `components/ui/*` keep winning while they exist** (app overrides layer). So 2.1 adds
the base with zero visible change, and later PRs delete Libellus' copies one group at a time.

| # | PR (Libellus) | Size | Guard | Rollback |
|---|---|---|---|---|
| ★2.1 | Add `@fabkho/ui-base` + `extends` (next to Regal) + `UI_BASE_LAYER`; base CSS import; tokens: add any missing contract variables to `design/tokens.json` (light/dark/sepia); `ui.text` plugin from i18n; contract test (tokens define `contract.json`). No component deleted. | M | `web` CI job (build, Vitest, Regal variants); `i18n-parity` | revert |
| 2.2 | Delete the identical ones: `Progress`, `Reveal`, `Switch`, `SwitchRow`, `TopBar`, `Button`, `RoundButton` (needs 1.3), `useArrival`, `useHideOnScroll`, `haptics`, `touch-active`. | S | Vitest; `full-e2e` label once (public repo, free minutes) | revert |
| 2.3 | Sheet stack: `Sheet`, `Confirm`, `useModalLayer`, `useSwipeDown`, `useBackDismiss` (+ e2e support key `uiLayer`), `useKeyboardInset` → base; drop app history wrapper in `router.options.ts`. Needs 1.1, 1.2. **Highest-risk PR.** | L | `sheet-focus`, `sheet-backdrop`, `rate-from-sheet` e2e; `keyboard`, `sheet-focus` Vitest; **manual iPhone checklist** (§6) | revert (self-contained) |
| 2.4 | Rows and fields: `Row`, `RowGroup`, `Field`, `TextArea`, `DateRow` (app passes `text` from `useDays`), `Segmented`, `Pill`, `EmptyState`, `ListMotion`. | M | Vitest; `full-e2e` once | revert |
| 2.5 | Media: `Cover` + `utils/cover.ts` split (`cloth.ts` from base), `Avatar`, `Ambient`, `Icon` (Libellus' app icons via `ui.icons`). Needs 1.5. | M | `work-covers`, `thumbhash-cache` Vitest; visual check of the shelf and book page | revert |
| 2.6 | CSS: base `ui.css` replaces the shared half of `main.css`; Libellus keeps fonts, profile view transition, dark `color-scheme`, Regal CSS. | M | build; visual check in light, dark, sepia | revert |
| 2.7 | Rename Libellus-only `Ui*` (book domain) to area names; add a test: `web/app/components/ui/` must not exist. | S | build; Vitest | revert |

After 2.7: base `1.0.0`.

### Wave 3 — the chat kit (extracted from Trappist's 1:1 chat)

Built in the base, proven by Trappist's existing chat first, then used by both features. Use a prerelease
channel (`0.x.0-chat.N`) so Trappist can try it before the release.

| # | Repo | PR | Size | Guard |
|---|---|---|---|---|
| ★3.1 | base | Pure helpers: `chatTimeline` (from `timeline.ts`; runs keyed by **sender id**, not mine/hers, so groups work; unread marker position from a read cursor), `replySwipe` (from `reply.ts`), `createOutbox` (from the queue in `stores/chat.ts`: injected `send`, storage key, `client_id` idempotency). Move `chat-timeline.test.ts`, `chat-reply.test.ts`, the queue part of `chat.test.ts`. | M | base Vitest |
| ★3.2 | base | Components: `UiChatThread` (fixed screen on the keyboard, `pin`, drag closes keyboard, load older at top, stick to bottom, accessory-bar fill), `UiChatBubble` (mine/theirs, tail, pending, failed + retry, long press, swipe to reply; slots: `default` body, `author`, `quote`, `reactions`, `meta`), `UiChatDay`, `UiChatUnread`, `UiChatQuote`, `UiReactionBar` (emoji list as prop). Playground page with fake data in both token sets. | L | base Vitest (gesture and layout logic is pure); playground build |
| ★3.3 | base | `UiChatComposer` (auto-grow, send, `enterkeyhint`, desktop Enter sends, phone Enter = newline; `actions` slot for chips that fold on focus), `UiVoiceBubble` + `useVoiceRecorder` + `useVoicePlayer`, `UiAvatarStack` (from Libellus `AlsoAvatars` idea), `UiVeil` (blurred content + reveal, for spoilers). | M | base Vitest (`chat-voice-rules` pure parts move) |
| ★3.4 | Trappist | `pages/friends/[id].vue` and `ChatMessage.vue` use the kit. Phone share, system messages, GIF provider stay in the app via slots. **Behaviour must stay identical.** Feed comments (`feed/[id].vue`) switch to `UiChatComposer comment mode` in the same PR or 3.5. | L | all `chat*` Vitest; `chat`, `chat-media`, `chat-voice` flows (owner-run once before merge, then at release); manual iPhone keyboard check |
| 3.5 | Trappist | Feed comment bar on `UiChatComposer`; `ReactionBar` callers on `UiReactionBar`. | S | `feed-*` Vitest; Feed flow at release |

### Wave 4 — the features (out of scope; only where they plug in)

| Feature | Uses from the base | App work (not in this plan) |
|---|---|---|
| **Group chats (Trappist)** | everything in 3.1–3.3; `author` slot, `UiAvatarStack` for "seen by", `UiChatUnread` | schema: `conversation_members`, RLS beyond `conversation_party()`, per-member read cursor, reactions per member already fit; realtime fan-out on the per-member channel; push |
| **Buddy reads (Libellus)** | same + `UiVeil` (spoilers past the reader's section), `UiSegmented`/`UiPill` for sections | schema: buddy read, members, sections, messages per section; spoiler rule from reading progress; **realtime**: today stubbed out (owner decision, §6.2) or polling on focus |

### Wave 5 — later candidates (no date; only when both apps use them unchanged)

`CodeInput`, `utils/idle`, the app-update flow (`utils/appUpdate`, store, plugin, sheet), `useCrop` + crop
math, `bootRecovery`, What's-new rule. Each is a separate small PR pair. Not needed for the features.

### Order and the critical path

```
Wave 0:  ★0.1 ──► ★0.2 ──► ★0.3
                    │
Wave 1:             ├──► 1.1 ─ 1.2 ─ 1.3 ─ 1.4 ─ 1.5 ─ 1.6     (beside the path)
                    │
Wave 2:             ├──► ★2.1 ──► 2.2 ─ 2.3* ─ 2.4 ─ 2.5* ─ 2.6 ─ 2.7   (*needs wave-1 parts)
                    │      │
Wave 3:             └──► ★3.1 ──► ★3.2 ──► ★3.3 ──► ★3.4 ──► 3.5
                           │                          │
                           ▼                          ▼
            Libellus can render the kit     Group chats + buddy reads can START
```

Why this path is short: buddy reads only need Libellus to **have** the base (2.1), not to have deleted its own
copies (2.2–2.7). The kit's components import their base siblings explicitly (§3.1), so Libellus' older
`UiSheet` does not leak into the chat. Trappist's 3.4 proves the kit on a chat that members use every day
before Libellus builds on it.

Critical path: 0.1 (M) + 0.2 (S–M) + 0.3 (S) + 2.1 (M) + 3.1 (M) + 3.2 (L) + 3.3 (M) + 3.4 (L)
≈ **8–11 working days**. 2.1 can run in parallel with 3.1–3.3, which shortens it to ~7–9 days if two
workers run.

---

## 5. Release and day-to-day flow (with option D)

| Step | What happens | Who / cost |
|---|---|---|
| 1. Change | PR in `fabkho/ui-base`; developed with `UI_BASE_LAYER=../ui-base` in an app, or in the playground | base CI (public: free) |
| 2. Release | merge → release-please PR → merge → tag, GitHub release, `npm publish --provenance` | ~2 min, free |
| 3. Bump | Renovate/Dependabot (or one command) opens a bump PR in each app | Trappist `check` 3 billed min; Libellus free |
| 4. Ship | each app ships on its own release schedule; e2e flows at release as today | unchanged |
| Hotfix | patch release + bump PR in the affected app | same as above |
| Rollback | revert the bump PR (lockfile goes back) or a Pages rollback; the base is never "deployed" | 1 PR |

Rules for agents (go into both `web/AGENTS.md` in wave 0/2):

- Never edit base code inside an app. A missing feature in a `Ui*` part = a base PR.
- Big features (the chat kit) use a prerelease tag; the app PR pins the prerelease and is merged only after the
  final release is pinned.
- One Orca worktree per repo touched; the app worktree sets `UI_BASE_LAYER` to the base worktree.

---

## 6. Risks, open questions, effort

### 6.1 Risks

| # | Risk | Likelihood / impact | Mitigation |
|---|---|---|---|
| 1 | **Libellus' sheet/keyboard swap (2.3) regresses iOS** — focus timing, keyboard lift, accessory bar, drag in content. Both sides fixed real iOS bugs differently; WebKit e2e is not a real iPhone. | M / H | Merge Libellus' fixes into the base first (1.1, 1.2); 2.3 is one revertable PR, off the critical path; a short manual checklist on an iPhone (iOS 26, Safari + Home Screen app): open sheet with field, keyboard up/down, drag in scrolled content, system Back, palette, chat. |
| 2 | **Release friction** (base PR + release + bump in two apps) makes people or agents patch locally and fork again. | H / M | env-var link + playground, prereleases, batched bumps, Renovate; the "no `components/ui/` in apps" test (2.7) and the AGENTS.md rule; contract test fails if an app shadows a base component outside an allowlist. |
| 3 | **Buddy reads need realtime that Libellus removed** (`realtime-js` stubbed to save ~95 KB). | H / M (not a UI risk, but on the path to the feature) | Owner decision (§6.2): lazy-load realtime only on the buddy-read screen, or poll on focus/visibility as a first version. |
| 4 | **i18n mismatch**: Libellus words move from `$t` inside components to `ui.text` and props; a missing word shows English or nothing. | M / M | `ui.text` keys in Libellus' `i18n-parity` test; Libellus `german-pass` e2e at its release. |
| 5 | Chat kit is over-generalised (designed for features that do not exist yet). | M / M | Extract from the working 1:1 chat (3.4 must be behaviour-identical); only add the 4 group/buddy parts listed in 1.7; data stays in apps. |
| 6 | Auto-import collisions while both copies exist (app and base export `useKeyboardInset`, `UiSheet`). | M / L | Spike in 0.2 checks the override order; base imports its siblings explicitly. |
| 7 | Public package: code and icons are visible. | L / L | Libellus' copy is already public; no Bookretreats copy or data in the base (contract test). |
| 8 | Version skew: one app lags behind for months. | M / L | Max one major behind; Renovate; breaking changes only with both bump PRs listed. |

### 6.2 Open questions for the owner

1. **Public npm OK?** Otherwise GitHub Packages (token in both Pages projects and both CIs) or option C (giget).
2. **Name** of repo and package (working name `ui-base`), and keep the `Ui` prefix?
3. **Realtime in Libellus** for buddy reads: lazy-loaded realtime, or polling first?
4. **Domain icons**: move `orga`, `paw`, `ticket`, `cake` (Trappist) and `leading*`, `margins*` (Libellus) to the apps?
5. **Manual flows on branches**: may 0.2, 2.3 and 3.4 dispatch the e2e flows once before merge (Trappist ~9 billed
   minutes each), or only at release?
6. **Same look or same parts?** Should both apps share one chat *look* (bubble shape, motion) with only tokens
   different, or may an app restyle the bubble through slots? This plan assumes: same look, tokens differ.
7. **Wave 5** (app-update flow, crop, code input, what's-new): in the same package, or keep the base pure UI?
8. **Trappist's vaul member sheet**: stays app-only (as today), or should the base gain a detent sheet later?

### 6.3 Effort

| Wave | PRs | Sizes | Days (one person + agents) |
|---|---:|---|---:|
| 0 vehicle | 3 | M, S–M, S | 2–3 |
| 1 drift merge | 6 (+ bumps) | M, S, M, S, M, S | 4–5 |
| 2 Libellus adopts | 7 | M, S, L, M, M, M, S | 7–10 |
| 3 chat kit | 5 | M, L, M, L, S | 6–8 |
| **Total (waves 0–3)** | **21 + bump PRs** | | **~18–26** |
| Critical path | 8 | | **8–11** (7–9 with two workers) |

Wave 4 (the features) and wave 5 are not counted.

---

## 7. What "done" looks like for the base

- Both apps `extends` the same version of `@fabkho/ui-base`; neither has `components/ui/` or `layers/ui/`.
- Each app's contract test passes (tokens define every variable the base reads; no shadowed base components).
- The chat kit runs Trappist's 1:1 chat and Feed comments with no behaviour change.
- A new shared part is one base PR + two bump PRs, and nobody copies code between the repos any more.

---

## 8. Evidence index (main files read)

Trappist: `web/AGENTS.md`, `web/nuxt.config.ts`, `web/package.json`, `web/layers/ui/**` (code and its README as
documentation of the current code), `web/tests/ui-layer.test.ts`, `web/app/components/chat/*`,
`web/app/pages/friends/[id].vue`, `web/app/stores/chat.ts`, `web/app/data/{chat,realtime}.ts`,
`supabase/migrations/20261110120000_conversations.sql`, `20270224120000_message_reactions.sql`,
`docs/CI.md`, `SPEC.md` §2, `.github/workflows/*`.

Libellus (`origin/main`, read with `git show` / `git ls-tree` only): `web/app/components/ui/*`,
`web/app/composables/*`, `web/app/utils/{keyboard,motion,hideOnScroll,haptics,sheetFocus,statusBarDim,theme,cover}.ts`,
`web/app/assets/css/main.css`, `web/nuxt.config.ts`, `web/regal.config.ts`, `web/package.json`,
`web/app/components/shell/*`, `web/app/components/friends/{AlsoAvatars,LikeButton}.vue`, `.github/workflows/ci.yml`,
`git log --since=2026-10-07` on the shared paths.

---

## 9. Independence

What I did **not** read (and what the inventory sub-agents were told, verbatim, not to read):

- No file named `ui-layer-plan*` or `ui-base*plan*` (other than this one), in either repo or on any branch.
  I did not look at branch `fabkho/ui-base-3`.
- No GitHub issue or PR: not trappist #70, #152, #154, not libellus #330, nor any issue/PR about a shared UI
  layer or a chat layer. `gh` was not used at all.
- Nothing named `fabkho/ui` was searched for or opened.
- No file under `docs/plans/` or `docs/proposals/` in either repo (except writing this file).

Things I came across by accident, and what I did:

- `web/layers/ui/README.md` lines 5–6 cite "issue #70" and a port-plan document on a prototype branch. I did not
  follow either. I read the rest of that README as documentation of the current layer code. Its section
  "Changes against Libellus" is written as a to-do list for Libellus; I used it only as a list of current
  differences and checked them against the code with diffs (sub-agent `drift-ui` worked from diffs alone).
- `design/tokens.json` mentions `docs/design-variants/decision.md`; not opened.
- A sub-agent saw a file name `ui-base-plan-b-spec.md` in `/tmp` while listing it. Only the name was seen, not
  the content.
- Libellus' file list shows `docs/proposals/social*`; not opened.

The recommendation, the waves and the chat-kit split are my own reading of the code above.
