import { describe, expect, it } from 'vitest'
import { MEDIA_URL_RETRY_MS, worthSigningAgain } from '@/data/media'

/**
 * The rule behind a picture that failed to load (audit 2026-10-14: 34 signed URLs came back as 400,
 * "exp claim timestamp check failed", 19 feed-media and 14 chat-media). A URL that ran out is asked
 * for again; one that was signed a moment ago is not — the file itself is gone, and a second URL
 * would be just as dead. Both stores that hold the URLs (stores/feed.ts, stores/chat.ts) ask this,
 * the browser is not part of it.
 */
describe('signing a picture again', () => {
  it('asks again for a URL that has had time to run out', () => {
    expect(worthSigningAgain(1_000, 1_000 + MEDIA_URL_RETRY_MS)).toBe(true)
    expect(worthSigningAgain(1_000, 1_000 + MEDIA_URL_RETRY_MS + 1)).toBe(true)
    // The Feed's URLs live ten minutes by then, the chat's twelve: the ordinary case is a page that
    // came back from the background long after.
    expect(worthSigningAgain(1_000, 1_000 + 15 * 60_000)).toBe(true)
  })

  it('does not ask again within the window: that file is not there', () => {
    expect(worthSigningAgain(1_000, 1_000)).toBe(false)
    expect(worthSigningAgain(1_000, 1_000 + MEDIA_URL_RETRY_MS - 1)).toBe(false)
  })

  it('asks again for a picture nothing was signed for here (her own, picked on this phone)', () => {
    expect(worthSigningAgain(null, 1_000)).toBe(true)
    expect(worthSigningAgain(undefined, 1_000)).toBe(true)
  })
})
