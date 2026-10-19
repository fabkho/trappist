// Where the shared UI base comes from (@fabkho/ui, docs/ui-layer-plan.md §3): the installed package, or
// a local checkout of it when `UI_LAYER` is set (`UI_LAYER=/path/to/fabkho-ui pnpm dev`), so a change to the
// base is tried in this app before it is released. Nuxt reads it as `extends`, and the `#ui` alias follows.
export const uiLayer = () => process.env.UI_LAYER || '@fabkho/ui'
