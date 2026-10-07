# Web app — rules for agents

Nuxt 4 SPA (`ssr: false`), Vue 3 `<script setup>`, TypeScript, Tailwind v4, Pinia. This app is the
reference for every platform (SPEC.md §2): what it does is what a native port will copy, so keep its
behavior explicit and its layers clean.

## Commands (from `web/`)
- `pnpm dev` — needs `.env` (copy `.env.example`) and `supabase start` in the repo root.
- `pnpm test` — Vitest against the local stack: the data layer, and the stores and route guard with a Nuxt stand-in
  (`tests/support/nuxt.ts`). No mocks of the database. Two Vitest projects (`vitest.config.ts`): `pnpm test:unit`
  runs the files that import no stack fixture (milliseconds, no stack needed), `pnpm test:stack` the rest.
- `pnpm e2e` — Playwright, iPhone viewport, WebKit: the critical journeys only (≈ 47 flows, about a minute; first
  `pnpm exec playwright install webkit`). Not in CI (docs/CI.md).
- `pnpm guide` — the install guide's screenshots (`scripts/guide.spec.ts`, docs/guide/README.md). A script, not a test.
- `pnpm build` — `nuxt generate` to `.output/public`.
- No full typecheck runs (`nuxi typecheck`) unless asked.

## Architecture
- Page → Pinia store → repository in `app/data/` → `useBackend()`.
- Pages and components render state and forward actions. No Supabase calls in them.
- `app/data/` is framework-free TypeScript (no Nuxt auto-imports), so Vitest drives it in plain Node.
- Authorization lives in the database (RLS), never in the client.

## UI
- Mobile only: tab bar, bottom sheets (`vaul-vue`), 44px touch targets, `env(safe-area-inset-*)`.
  No desktop layouts.
- Colors, spacing, radii, type: only Tailwind utilities from the generated theme (`bg-surface`,
  `px-md`, `rounded-pill`, `text-caption`). Never hex values or arbitrary px in components. Tokens come
  from `design/tokens.json` (`cd design && pnpm tokens`); never edit `tokens.generated.css`.
- Shared UI (layout C): the `Ui*` components, composables and utilities of `layers/ui` (Libellus'
  design system as a Nuxt layer). Read `layers/ui/README.md` first: the layer imports nothing from
  the app, reads tokens only as CSS variables, and every change against Libellus is listed there.
  Two colour themes (Papier, Blau) on `html[data-theme]` (`utils/theme.ts`); never style per theme
  in a component.
- Motion: only the tokens (`--duration-*`, `ease-*` / `--ease-*`, the named exceptions in
  `--expressive-*`); never a `cubic-bezier()`, a raw `ease-in/out` or a millisecond in a component
  (`tests/motion.test.ts` checks). Script motion reads them with `durationToken` / `easingToken`
  (`parseDuration`: the built CSS writes `.25s`). docs/MOTION.md says which one and why.
- Accessible primitives from Reka UI for dialogs, menus, comboboxes.
- Every interactive element gets `data-testid="<screen>.<element>"`.
- Copy is German, "du" form, in one module.

## Definition of done for a screen
1. Works against the local stack on a phone viewport.
2. Behavior covered where it lives: a rule or a query in `tests/` (Vitest against the local stack), a store or
   the route guard in `tests/` with `tests/support/nuxt.ts`, a database rule in pgTAP (`supabase/tests/`). Look at
   what is already there before writing a new case.
3. A Playwright flow in `e2e/` **only for a critical journey**: something a member does across screens and the
   backend that would silently break otherwise (sign-up, a message arriving, a request accepted, a ban). Not for
   animation, physics, pixel layout, copy, a permutation of a pure decision (that is a unit test) or a refusal
   (that is a rule). A new screen usually joins an existing flow instead of getting its own.
4. Entry in `docs/parity.md`: states, actions, edge cases, exact error copy, IDs.

`e2e/` stays small on purpose (it is the part that costs minutes on every change): before adding a flow, check
whether one of the existing ones can take one more step. A flow has one `test()` per journey; several
assertions in one run are cheaper than several runs.
