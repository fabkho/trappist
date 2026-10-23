/**
 * What the service worker keeps of Supabase Storage (`nuxt.config.ts`,
 * `pwa.workbox.runtimeCaching`), and the one thing the app itself does with it.
 *
 * The egress lesson (web/AGENTS.md, "Storage images"): a private object comes back
 * through a *new* signed URL on every call — `createSignedUrls` mints a fresh
 * `token` (and with it a fresh `Expires`), so the same picture has a different
 * address every fifteen minutes and neither the browser's HTTP cache nor a
 * plain CacheFirst ever sees the same URL twice. Every look at the Feed's
 * photos therefore downloaded them again (measured: 12.6 MB for ten posts, on
 * every visit). The rule below keys the cache on the object's **path** instead,
 * so a re-signed URL is the same picture: the first view is the only view that
 * costs anything, for as long as the entry lives.
 *
 * The public buckets (a face, a cover) need no such trick: their URL does not
 * change, and a cover's name is a content hash while a photo's name carries the
 * time of its upload (`avatar-<unix ms>.jpg`, `newAvatarPath`), so the full URL is
 * the key and a replaced picture is a new key. (Photos stored before kept `avatar.jpg`
 * and carried `?v=<profiles.updated_at>`; that query is gone, it changed on any profile write.) Both are kept because a face is drawn on nearly every screen.
 *
 * Only the app's own Storage traffic is touched; everything else (the map's
 * tiles, KLIPY's GIFs, Open Library's author photos) keeps whatever the network
 * does. Responses are cached by status only (`0` is the opaque response of a
 * cross-origin `<img>`, which is what a Storage picture is), so a refused
 * request is never kept.
 */

/** The cache of the public objects: faces and covers. */
export const PUBLIC_IMAGE_CACHE = 'storage-public-images'
/** The cache of the signed, private objects: the chat's and the Feed's pictures and recordings. */
export const MEDIA_CACHE = 'storage-signed-media'

/** How many faces and covers the browser keeps (about 30 faces + the covers of every shelf seen). */
export const PUBLIC_IMAGE_ENTRIES = 250
/** A cover is a content hash and a face is versioned, so both may be kept for a month. */
export const PUBLIC_IMAGE_MAX_AGE_SECONDS = 30 * 24 * 60 * 60

/**
 * How many private objects the browser keeps: a conversation's and a Feed page's
 * worth of pictures, so scrolling back through either costs nothing.
 */
export const MEDIA_ENTRIES = 150
/** How long a private picture stays: a week of coming back to the same chat or post. */
export const MEDIA_MAX_AGE_SECONDS = 7 * 24 * 60 * 60

/**
 * Both patterns start at the URL's beginning (`^https?://<host>`), and both must:
 * Workbox only ever asks a `RegExpRoute` for a *cross-origin* URL when the pattern
 * matches the whole address from its first character
 * (`workbox-routing/src/RegExpRoute.ts`: `url.origin !== location.origin && result.index !== 0`
 * → no match). A pattern that only held the path matched nothing at all in the first
 * version of this file, and every picture was fetched again.
 */

/** The public objects of ours: a member's face, a book's or a screen's cover. */
export const PUBLIC_IMAGE_URL = /^https?:\/\/[^/]+\/storage\/v1\/object\/public\/(?:avatars|covers)\//

/**
 * The signed, private objects of ours: the chat's and the Feed's pictures and recordings, and a group's picture
 * (`chat-group-photos`: its name is its version, so the picture is the same one for as long as the path stands).
 */
export const MEDIA_URL = /^https?:\/\/[^/]+\/storage\/v1\/object\/sign\/(?:chat-media|feed-media|chat-group-photos)\//

/**
 * The cache key of a signed object: its URL without the signature. Two signed
 * URLs of the same object differ only in `token` (and the `Expires` that goes
 * with it), so dropping the query is what makes the second view free.
 *
 * Defined on its own and written plainly: Workbox copies this function's source
 * into the generated worker (`workbox-build/lib/runtime-caching-converter.ts`),
 * where nothing outside it exists. Keep it self-contained and free of TypeScript
 * that a build step could rewrite.
 */
export const cacheKeyWithoutSignature = ({ request }: { request: Request }): string =>
  request.url.split('?')[0] as string

/**
 * What the worker routes through which cache (the order matters: the signed rule
 * comes first, though no URL matches both).
 */
export const storageRuntimeCaching = [
  {
    urlPattern: MEDIA_URL,
    handler: 'CacheFirst' as const,
    options: {
      cacheName: MEDIA_CACHE,
      plugins: [{ cacheKeyWillBeUsed: cacheKeyWithoutSignature }],
      cacheableResponse: { statuses: [0, 200] },
      expiration: {
        maxEntries: MEDIA_ENTRIES,
        maxAgeSeconds: MEDIA_MAX_AGE_SECONDS,
        purgeOnQuotaError: true,
      },
    },
  },
  {
    urlPattern: PUBLIC_IMAGE_URL,
    handler: 'CacheFirst' as const,
    options: {
      cacheName: PUBLIC_IMAGE_CACHE,
      cacheableResponse: { statuses: [0, 200] },
      expiration: {
        maxEntries: PUBLIC_IMAGE_ENTRIES,
        maxAgeSeconds: PUBLIC_IMAGE_MAX_AGE_SECONDS,
        purgeOnQuotaError: true,
      },
    },
  },
]

/** The Cache Storage of the browser, as much of it as this file needs. */
export type CacheStorageLike = {
  keys?: () => Promise<string[]>
  delete: (name: string) => Promise<boolean>
}

/**
 * Empties the cache of the private objects. Called when she signs out: the
 * pictures of her conversations and of the Feed are nobody else's, and a second
 * member on the same phone must not be handed them out of the worker's cache
 * (web/AGENTS.md, "Storage images").
 */
export async function clearMediaCache(caches: CacheStorageLike | undefined): Promise<void> {
  if (!caches) return
  try {
    await caches.delete(MEDIA_CACHE)
  } catch {
    // A browser without Cache Storage (or a refused delete) costs nothing here:
    // the entries age out on their own.
  }
}
