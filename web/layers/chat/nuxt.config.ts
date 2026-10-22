// The chat layer (docs/plans/groups.md, „Port to BetterReads“): the chat's client logic, framework-free
// TypeScript behind an adapter, shaped like `@fabkho/ui` so it can leave the app by a subtree split. The source is
// `app/`; its files import each other and Vue explicitly (no auto-imports in the layer). The app reaches them as
// `#layers/chat/app/utils/queue`; `tests/chat-layer.test.ts` guards the rules.
export default defineNuxtConfig({
  $meta: { name: 'chat' },
})
