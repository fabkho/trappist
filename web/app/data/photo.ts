// Moved into the chat layer (docs/plans/groups.md, „Port to BetterReads“); the chat, the Feed's photo posts and the avatar face
// keep their imports from here. A relative path, not `#layers/chat/…`: `e2e/chat-media.spec.ts` loads `hasMetadata` through
// `chatPhoto.ts` in Playwright's own loader, which does not know the Nuxt alias.
export * from '../../layers/chat/app/utils/photo'
