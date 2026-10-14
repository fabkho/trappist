/**
 * What a private picture's signed URL that failed to load means: ask again, or give up.
 *
 * The Feed's and the chat's pictures live in private buckets (`feed-media`,
 * `chat-media`) and are drawn from URLs signed for fifteen minutes
 * (`FEED_MEDIA_URL_SECONDS`, `MEDIA_URL_SECONDS`). A page that outlives them —
 * a PWA coming back from the background — asks for one that has run out: the
 * browser gets a 400 ("exp claim timestamp check failed"; 34 of them in the
 * audit of 2026-10-14, 19 feed-media and 14 chat-media) and the tile stays
 * empty. Signing the same path again is what fixes it — unless the URL was
 * signed a moment ago, which means the file itself is gone (deleted, or never
 * uploaded) and the next URL would be just as dead.
 *
 * Nothing here signs anything: the stores that hold the URLs make the decision
 * (`stores/feed.ts`, `stores/chat.ts`), this is only its rule.
 */

/**
 * A URL younger than this is not a signature that ran out: it is a file that is
 * not there, and asking again would only cost a round trip.
 */
export const MEDIA_URL_RETRY_MS = 5_000

/**
 * Whether a picture is worth signing again after it failed to load. `signedAt`
 * is when the URL it was drawn from was made (`null` when nothing was signed
 * here yet: her own photo picked on this phone), `now` the moment of the failure.
 */
export function worthSigningAgain(signedAt: number | null | undefined, now: number): boolean {
  return signedAt == null || now - signedAt >= MEDIA_URL_RETRY_MS
}
