import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  cacheKeyWithoutSignature,
  clearMediaCache,
  MEDIA_CACHE,
  MEDIA_ENTRIES,
  MEDIA_MAX_AGE_SECONDS,
  MEDIA_URL,
  PUBLIC_IMAGE_CACHE,
  PUBLIC_IMAGE_URL,
  storageRuntimeCaching,
} from '@/utils/storageCache'

/**
 * The service worker's Storage rules (web/AGENTS.md, "Storage images"): a private
 * picture is fetched once, however often its signed URL is minted anew. The
 * cache key is the whole trick, so it is what these tests hold on to; no stack,
 * no browser.
 */
describe('the worker\'s Storage cache', () => {
  const signed = (path: string, token: string) =>
    `https://project.supabase.co/storage/v1/object/sign/chat-media/${path}?token=${token}`

  it('keys a signed object by its path, so a re-signed URL is the same picture', () => {
    const path = 'conversation/member/photo.jpg'
    const first = signed(path, 'eyJhbGciOi.one')
    const second = signed(path, 'eyJhbGciOi.two')
    expect(first).not.toBe(second)
    expect(cacheKeyWithoutSignature({ request: new Request(first) })).toBe(
      'https://project.supabase.co/storage/v1/object/sign/chat-media/conversation/member/photo.jpg',
    )
    expect(cacheKeyWithoutSignature({ request: new Request(first) })).toBe(
      cacheKeyWithoutSignature({ request: new Request(second) }),
    )
  })

  // Workbox only asks a pattern about a cross-origin URL when it matches from the
  // first character (`RegExpRoute`), so the pattern has to carry the origin; a
  // path-only pattern matches nothing and every picture is fetched again.
  it('keeps a group picture under its path: a re-signed URL of the face is the same cache entry', () => {
    const face = 'https://project.supabase.co/storage/v1/object/sign/chat-group-photos/9f1c2f3e-0000-4000-8000-000000000001/photo-1789000000000-256.jpg'
    const key = (url: string) => cacheKeyWithoutSignature({ request: new Request(url) })
    expect(key(`${face}?token=a`)).toBe(face)
    expect(key(`${face}?token=b`)).toBe(key(`${face}?token=a`))
    // The private rule owns it, with the signature stripped: it is never routed through the public cache.
    expect(PUBLIC_IMAGE_URL.test(`${face}?token=a`)).toBe(false)
    expect(storageRuntimeCaching[0]!.options.plugins).toBeDefined()
  })

  it('anchors both patterns at the start of the URL (Workbox asks a cross-origin URL for a whole match)', () => {
    const cases: Array<[RegExp, string]> = [
      [MEDIA_URL, 'https://project.supabase.co/storage/v1/object/sign/chat-media/me/a.jpg?token=x'],
      [PUBLIC_IMAGE_URL, 'https://project.supabase.co/storage/v1/object/public/covers/books/aa.jpg'],
    ]
    for (const [pattern, url] of cases) {
      expect(pattern.source.startsWith('^https?')).toBe(true)
      expect(pattern.exec(url)?.index).toBe(0)
      // A path on its own (a same-origin stub of a dev stack) is not a Storage object of ours.
      expect(pattern.exec('/storage/v1/object/public/avatars/me/avatar.jpg')).toBeNull()
    }
  })

  it('routes the private and the public objects apart, each through its own cache', () => {
    expect(storageRuntimeCaching).toHaveLength(2)
    const [media, images] = storageRuntimeCaching
    expect(MEDIA_URL.test('https://project.supabase.co/storage/v1/object/sign/feed-media/me/a.jpg?token=x')).toBe(true)
    expect(MEDIA_URL.test('https://project.supabase.co/storage/v1/object/sign/chat-media/me/a.jpg?token=x')).toBe(true)
    expect(MEDIA_URL.test('https://project.supabase.co/storage/v1/object/public/avatars/me/avatar.jpg')).toBe(false)
    expect(MEDIA_URL.test('https://project.supabase.co/storage/v1/object/sign/chat-group-photos/c/photo-1-256.jpg?token=x')).toBe(true)
    expect(PUBLIC_IMAGE_URL.test('https://project.supabase.co/storage/v1/object/public/avatars/me/avatar.jpg?v=1')).toBe(true)
    expect(PUBLIC_IMAGE_URL.test('https://project.supabase.co/storage/v1/object/public/covers/books/aa.jpg')).toBe(true)
    // A bucket of our own that is not a picture (the app's own assets) is left alone.
    expect(PUBLIC_IMAGE_URL.test('/_nuxt/entry.js')).toBe(false)
    expect(media!.options.cacheName).toBe(MEDIA_CACHE)
    expect(images!.options.cacheName).toBe(PUBLIC_IMAGE_CACHE)
    expect(media!.options.cacheName).not.toBe(images!.options.cacheName)
    // The public objects keep their full URL as the key: `?v=` is what makes a
    // replaced face a new picture, and a cover's name is a content hash.
    expect(images!.options.plugins).toBeUndefined()
  })

  it('keeps both caches bounded, and never keeps a refusal', () => {
    for (const rule of storageRuntimeCaching) {
      expect(rule.handler).toBe('CacheFirst')
      expect(rule.options.cacheableResponse.statuses).toContain(0)
      expect(rule.options.cacheableResponse.statuses).toContain(200)
      expect(rule.options.cacheableResponse.statuses).not.toContain(404)
      expect(rule.options.expiration.maxEntries).toBeGreaterThan(0)
      expect(rule.options.expiration.maxAgeSeconds).toBeGreaterThan(0)
      expect(rule.options.expiration.purgeOnQuotaError).toBe(true)
    }
    const [, images] = storageRuntimeCaching
    expect(images!.options.expiration.maxEntries).toBeGreaterThanOrEqual(MEDIA_ENTRIES)
    expect(MEDIA_MAX_AGE_SECONDS).toBeLessThan(images!.options.expiration.maxAgeSeconds!)
  })

  it('carries the key function as plain JavaScript (Workbox copies its source into the worker)', () => {
    const source = cacheKeyWithoutSignature.toString()
    expect(source).not.toMatch(/:\s*(Request|string|any)\b/)
    expect(source).toContain('request.url')
    expect(source).toContain('split')
  })
})

describe('clearing what she saw when she signs out', () => {
  it('empties the private cache and leaves the public pictures alone', async () => {
    const deleted: string[] = []
    await clearMediaCache({ delete: async (name) => (deleted.push(name), true) })
    expect(deleted).toEqual([MEDIA_CACHE])
  })

  it('says nothing when the browser has no Cache Storage, or refuses the delete', async () => {
    await expect(clearMediaCache(undefined)).resolves.toBeUndefined()
    await expect(
      clearMediaCache({
        delete: async () => {
          throw new Error('refused')
        },
      }),
    ).resolves.toBeUndefined()
  })
})

describe('the app wires the rules into the worker', () => {
  it('passes them to @vite-pwa/nuxt', () => {
    const config = readFileSync(fileURLToPath(new URL('../nuxt.config.ts', import.meta.url)), 'utf8')
    expect(config).toMatch(/runtimeCaching:\s*storageRuntimeCaching/)
    expect(config).toMatch(/import \{[^}]*storageRuntimeCaching[^}]*\} from '\.\/app\/utils\/storageCache'/)
  })
})
