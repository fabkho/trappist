// Where the chat layer comes from (@fabkho/chat, its README): the installed package, or a local checkout of it
// when `CHAT_LAYER` is set (`CHAT_LAYER=/path/to/fabkho-chat pnpm dev`), so a change to the layer is tried in this
// app before it is released. Nuxt reads it as `extends`, and `#layers/chat` follows.
//
// A one-entry list, not the bare string, for the reason `ui.config.ts` gives: under nuxt 4.6.3 a *string* `extends`
// does not survive the dev server, a list does.
export const chatLayer = () => [process.env.CHAT_LAYER || '@fabkho/chat']
