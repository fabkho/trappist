import { imageType } from './chat'

/**
 * The previews of the search lists (a book's cover, a series' poster) without one Edge Function invocation each
 * (web/AGENTS.md, "Edge Function calls"). Before: every row of a suggestion list asked `books?cover=` / `screens?poster=` on
 * its own, and every ask was an invocation on a cold isolate plus a `books_allowed` round trip (8.8 k of 14 k
 * invocations a day). Now:
 *
 *  - the asks of one moment are collected and go out as **one** batch call (`books {covers: [...]}`,
 *    `screens {posters: [...]}`), answered as base64 in the order asked;
 *  - what has come once stays on the phone, in the Cache Storage under a name of its own (`PREVIEW_CACHE`), so
 *    the same cover next week costs nothing; it is public catalogue art, keyed by the catalogue's address, and
 *    is emptied when she signs out together with the other caches of this kind (`clearPreviewCache`);
 *  - what is loaded in this session is remembered as an object URL, a failure is not (it may load next time).
 *
 * Framework-free: the browser's pieces (`caches`, `URL.createObjectURL`) are passed in, so Vitest drives it.
 */

/** The Cache Storage cache of the previews. */
export const PREVIEW_CACHE = 'search-previews'
/** More previews than this and the oldest go. */
export const PREVIEW_ENTRIES = 200
/** A preview is catalogue art; a month is long enough to matter and short enough to follow a changed cover. */
export const PREVIEW_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000
/** The asks of this long a moment are one batch (the rows of a list are asked for in one loop, a few ms apart at most). */
export const PREVIEW_BATCH_WINDOW_MS = 25
/** The most one batch call carries (supabase/functions/books/covers.ts, MAX_PREVIEW_BATCH). */
export const PREVIEW_BATCH_MAX = 8

/** Where the previews are kept between sessions; all optional behind it, a failure is a miss. */
export type PreviewStore = {
  get: (key: string) => Promise<Blob | null>
  put: (key: string, blob: Blob) => Promise<void>
}

/** The slice of the browser's Cache Storage this needs. */
export type CacheStorageSlice = {
  open: (name: string) => Promise<{
    match: (request: string) => Promise<Response | undefined>
    put: (request: string, response: Response) => Promise<void>
    keys: () => Promise<readonly { url: string }[]>
    delete: (request: string | { url: string }) => Promise<boolean>
  }>
  delete: (name: string) => Promise<boolean>
}

/** The Cache Storage wants an address for a key; this is one that belongs to nobody. */
const addressOf = (key: string) => `https://search-previews.invalid/${encodeURIComponent(key)}`

/** A `PreviewStore` over the Cache Storage; undefined where the browser has none (then nothing is kept). */
export function cachePreviewStore(storage: CacheStorageSlice | undefined, now: () => number = Date.now): PreviewStore | undefined {
  if (!storage) return undefined
  return {
    async get(key) {
      try {
        const cache = await storage.open(PREVIEW_CACHE)
        const hit = await cache.match(addressOf(key))
        if (!hit) return null
        const at = Number(hit.headers.get('x-stored-at'))
        if (!Number.isFinite(at) || now() - at > PREVIEW_MAX_AGE_MS) {
          await cache.delete(addressOf(key))
          return null
        }
        return await hit.blob()
      } catch {
        return null
      }
    },
    async put(key, blob) {
      try {
        const cache = await storage.open(PREVIEW_CACHE)
        await cache.put(
          addressOf(key),
          new Response(blob, { headers: { 'content-type': blob.type, 'x-stored-at': String(now()) } }),
        )
        const keys = await cache.keys()
        // Insertion order: the first ones are the oldest.
        for (const old of keys.slice(0, Math.max(0, keys.length - PREVIEW_ENTRIES))) await cache.delete(old)
      } catch {
        // Not kept: the next look asks again.
      }
    },
  }
}

/** Empties the previews. Called when she signs out (app/stores/session.ts): what she searched for is hers. */
export async function clearPreviewCache(storage: Pick<CacheStorageSlice, 'delete'> | undefined): Promise<void> {
  if (!storage) return
  try {
    await storage.delete(PREVIEW_CACHE)
  } catch {
    // Ages out on its own.
  }
}

/** A base64 string as a Blob with the image type its first bytes name; null for anything that is no picture. */
export function previewBlob(base64: unknown): Blob | null {
  if (typeof base64 !== 'string' || !base64) return null
  let binary: string
  try {
    binary = atob(base64)
  } catch {
    return null
  }
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0))
  const type = imageType(bytes.slice(0, 12))
  return type.startsWith('image/') ? new Blob([bytes], { type }) : null
}

/** Reads a batch answer (`{covers: [...]}` or `{posters: [...]}`) as one Blob or null per key asked; null if it is no batch answer. */
export function readPreviewBatch(data: unknown, field: 'covers' | 'posters', count: number): (Blob | null)[] | null {
  const list = (data as Record<string, unknown> | null)?.[field]
  if (!Array.isArray(list)) return null
  return Array.from({ length: count }, (_, n) => previewBlob(list[n]))
}

export type PreviewLoader = {
  /** The object URL of the preview of `key`; null when there is none. Asks once per key and session. */
  load: (key: string) => Promise<string | null>
  /** The object URL of a preview that is already loaded, or null (not asked, still loading, none). */
  now: (key: string) => string | null
}

export type PreviewLoaderOptions = {
  /** Fetches up to PREVIEW_BATCH_MAX previews in one call: one Blob or null per key, in order; rejects when the call fails. */
  fetchBatch: (keys: string[]) => Promise<(Blob | null)[]>
  store?: PreviewStore
  /** Default `URL.createObjectURL`. */
  objectUrl?: (blob: Blob) => string
  windowMs?: number
}

export function createPreviewLoader(options: PreviewLoaderOptions): PreviewLoader {
  const objectUrl = options.objectUrl ?? ((blob: Blob) => URL.createObjectURL(blob))
  const windowMs = options.windowMs ?? PREVIEW_BATCH_WINDOW_MS
  const asked = new Map<string, Promise<string | null>>()
  const loaded = new Map<string, string>()
  let queue: { key: string; done: (blob: Blob | null) => void }[] = []
  let timer: ReturnType<typeof setTimeout> | null = null

  async function flush() {
    timer = null
    const batch = queue
    queue = []
    for (let at = 0; at < batch.length; at += PREVIEW_BATCH_MAX) {
      const part = batch.slice(at, at + PREVIEW_BATCH_MAX)
      let blobs: (Blob | null)[]
      try {
        blobs = await options.fetchBatch(part.map((item) => item.key))
      } catch {
        blobs = []
      }
      part.forEach((item, n) => {
        const blob = blobs[n] ?? null
        if (blob) void options.store?.put(item.key, blob)
        item.done(blob)
      })
    }
  }

  function fetchLater(key: string): Promise<Blob | null> {
    return new Promise((done) => {
      queue.push({ key, done })
      timer ??= setTimeout(() => void flush(), windowMs)
    })
  }

  return {
    load(key) {
      const remembered = asked.get(key)
      if (remembered) return remembered
      const loading = (async () => {
        const kept = (await options.store?.get(key)) ?? null
        const blob = kept ?? (await fetchLater(key))
        return blob ? objectUrl(blob) : null
      })().catch(() => null)
      asked.set(key, loading)
      void loading.then((url) => {
        // A failed preview may load next time.
        if (url === null) asked.delete(key)
        else loaded.set(key, url)
      })
      return loading
    },
    now(key) {
      return loaded.get(key) ?? null
    },
  }
}
