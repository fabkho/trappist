// Where the shared UI base comes from (@fabkho/ui, the base's README): the installed package, or
// a local checkout of it when `UI_LAYER` is set (`UI_LAYER=/path/to/fabkho-ui pnpm dev`), so a change to the
// base is tried in this app before it is released. Nuxt reads it as `extends`, and `#layers/ui` follows.
//
// A one-entry list, not the bare string, and that is load-bearing: under nuxt 4.6.3 a *string* `extends` no
// longer survives the dev server (release 1.30.0, run 40841424723). The layer never loaded there — no `Ui*`
// components, no composables, no `#layers/ui` alias, so `app/assets/css/main.css` could not reach the base's
// stylesheet and every page stayed blank; `nuxt generate` was unaffected, so `check` stayed green and only the
// release's flows saw it. The same source written as an array loads in both. Whatever carries the app's
// `extends` (c12 merges the dev server's own scan of `layers/*` in as `_extends`, a list) drops the scalar.
export const uiLayer = () => [process.env.UI_LAYER || '@fabkho/ui']
