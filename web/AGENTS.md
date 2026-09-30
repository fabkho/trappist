# Web app — rules for agents

Nuxt 4 SPA (`ssr: false`), Vue 3 `<script setup>`, TypeScript, Tailwind v4, Pinia. This app is the
reference for every platform (SPEC.md §2): what it does is what a native port will copy, so keep its
behavior explicit and its layers clean.

## Commands (from `web/`)
- `pnpm dev` — needs `.env` (copy `.env.example`) and `supabase start` in the repo root.
- `pnpm test` — Vitest data-layer suite against the local stack. No mocks.
- `pnpm e2e` — Playwright, iPhone viewport, WebKit.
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
- Accessible primitives from Reka UI for dialogs, menus, comboboxes.
- Every interactive element gets `data-testid="<screen>.<element>"`.
- Copy is German, "du" form, in one module.

## Definition of done for a screen
1. Works against the local stack on a phone viewport.
2. Data behavior covered in `tests/` where it touches Supabase.
3. A Playwright flow in `e2e/`.
4. Entry in `docs/parity.md`: states, actions, edge cases, exact error copy, IDs.
