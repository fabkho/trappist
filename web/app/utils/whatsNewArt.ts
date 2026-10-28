// Was ist neu, the pictures (r10-whats-new-rich, docs/plans/whats-new-rich.md): the drawings a note
// item may ask for with `art: <name>` on a line under its bullet. Plain TypeScript, no Vue: the names
// are the whole contract, `components/whats-new/Art.vue` maps each one to the component that draws it,
// and `tests/whats-new.test.ts` holds the two lists — and every `art:` in a real note file — to each
// other, so a typo in a note cannot quietly lose its picture. A name the app does not know draws
// nothing at all: the sentence is still there, and so is every item after it.
//
// The set is short on purpose. A picture is for a feature a member has to see — a gesture, a thread of
// answers — and a sentence is for everything else: a cue, a hint, a limit, a fix. Adding one is a
// component in `components/whats-new/art/` and a name here, nothing else.

/** The pictures this build can draw. */
export const WHATS_NEW_ART = ['buddy-read', 'chat-order', 'chat-reply', 'feed-books', 'feed-comments', 'feed-polls', 'group-chat', 'profile-recommend', 'two-places'] as const

export type WhatsNewArt = (typeof WHATS_NEW_ART)[number]

export const isKnownArt = (name: string): name is WhatsNewArt => (WHATS_NEW_ART as readonly string[]).includes(name)
