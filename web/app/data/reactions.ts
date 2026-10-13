/**
 * The six reactions a member can put on a message or a Feed post (owner's decision, test round 2), in the
 * bar's order. One per member and message / post; the database holds the same set (`reaction_emojis()`, and the
 * chat's own constraint), a pgTAP case asserts both are equal.
 */
export const REACTIONS = ['❤️', '😂', '😮', '😢', '🔥', '📚'] as const
export type ReactionEmoji = (typeof REACTIONS)[number]
export const isReaction = (value: unknown): value is ReactionEmoji =>
  typeof value === 'string' && (REACTIONS as readonly string[]).includes(value)
