// The photo pipeline is in the chat layer (@fabkho/chat, `app/utils/photo.ts`); the chat, the Feed's photo posts and the avatar face
// keep their imports from here. Playwright's own loader reaches neither the Nuxt alias nor a `.ts` file inside node_modules, so
// nothing a spec loads may import this file statically: `data/avatarFace.ts` imports it when a face is made, and
// `e2e/chat-media.spec.ts` has `hasMetadata` from `e2e/support/metadata.ts` (`tests/e2e-metadata.test.ts` keeps it equal to the layer's).
export * from '#layers/chat/app/utils/photo'
