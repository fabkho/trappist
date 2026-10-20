import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createBookSearch } from '@/data/bookSearch'
import {
  cachePreviewStore,
  clearPreviewCache,
  createPreviewLoader,
  PREVIEW_CACHE,
  PREVIEW_ENTRIES,
  PREVIEW_MAX_AGE_MS,
  previewBlob,
  readPreviewBatch,
  type CacheStorageSlice,
  type PreviewStore,
} from '@/data/previewImages'
import { createScreenSearch } from '@/data/screenSearch'
import { MAX_PREVIEW_BATCH, MAX_PREVIEW_BATCH_BYTES, previewAnswer, previewRequest, toBase64 } from '../../supabase/functions/books/covers'

/**
 * The previews of the search lists without one Edge Function invocation each (web/AGENTS.md, "Edge Function calls"): the
 * pure parts of the batch call (supabase/functions/books/covers.ts), the app's loader that collects the asks of
 * a moment into one call, and the on-device store. No stack: the function itself is not asked here.
 */

const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 2, 3])
const jpegBlob = () => new Blob([JPEG], { type: 'image/jpeg' })
const url = (blob: Blob) => `blob:${blob.size}`

describe('the batch call, the function side', () => {
  it('encodes bytes as base64 the app can read back', () => {
    expect(toBase64(Uint8Array.from([104, 105]))).toBe('aGk=')
    const big = new Uint8Array(100_000).fill(7)
    expect(atob(toBase64(big)).length).toBe(100_000)
  })

  it('answers one entry per image in order, null for a missing one', () => {
    expect(previewAnswer([JPEG, null, JPEG]).map((v) => v !== null)).toEqual([true, false, true])
  })

  it('stops adding images past the byte limit, so the answer stays small', () => {
    const half = new Uint8Array(MAX_PREVIEW_BATCH_BYTES / 2 + 1)
    const answer = previewAnswer([half, half, JPEG])
    expect(answer[0]).not.toBeNull()
    expect(answer[1]).toBeNull()
    expect(answer[2]).not.toBeNull()
  })

  it('reads the request as at most 8 distinct strings', () => {
    expect(previewRequest('x')).toEqual([])
    expect(previewRequest(null)).toEqual([])
    expect(previewRequest(['a', 'a', 7, '', 'b'])).toEqual(['a', 'b'])
    expect(previewRequest(Array.from({ length: 20 }, (_, n) => `u${n}`))).toHaveLength(MAX_PREVIEW_BATCH)
    expect(previewRequest(['x'.repeat(2000)])).toEqual([])
  })
})

describe('reading a batch answer', () => {
  it('turns base64 pictures into blobs and anything else into null', async () => {
    const blob = previewBlob(toBase64(JPEG))
    expect(blob?.type).toBe('image/jpeg')
    expect(blob?.size).toBe(JPEG.length)
    expect(previewBlob(toBase64(Uint8Array.from([60, 104, 116, 109, 108, 62, 1, 2, 3, 4, 5, 6])))).toBeNull()
    expect(previewBlob('***')).toBeNull()
    expect(previewBlob(null)).toBeNull()
  })

  it('is null for an answer that is no batch (an older function), one entry per key otherwise', () => {
    expect(readPreviewBatch({ items: [] }, 'covers', 2)).toBeNull()
    expect(readPreviewBatch(null, 'covers', 2)).toBeNull()
    const read = readPreviewBatch({ covers: [toBase64(JPEG)] }, 'covers', 2)
    expect(read).toHaveLength(2)
    expect(read?.[0]).toBeInstanceOf(Blob)
    expect(read?.[1]).toBeNull()
  })
})

describe('the preview loader', () => {
  it('collects the asks of one moment into one call, in the order asked', async () => {
    const fetchBatch = vi.fn(async (keys: string[]) => keys.map(() => jpegBlob()))
    const loader = createPreviewLoader({ fetchBatch, objectUrl: url, windowMs: 0 })
    const got = await Promise.all(['a', 'b', 'c'].map((key) => loader.load(key)))
    expect(fetchBatch).toHaveBeenCalledTimes(1)
    expect(fetchBatch).toHaveBeenCalledWith(['a', 'b', 'c'])
    expect(got).toEqual([url(jpegBlob()), url(jpegBlob()), url(jpegBlob())])
  })

  it('splits a long ask into calls of at most 8', async () => {
    const fetchBatch = vi.fn(async (keys: string[]) => keys.map(() => jpegBlob()))
    const loader = createPreviewLoader({ fetchBatch, objectUrl: url, windowMs: 0 })
    await Promise.all(Array.from({ length: 11 }, (_, n) => loader.load(`k${n}`)))
    expect(fetchBatch.mock.calls.map(([keys]) => keys.length)).toEqual([8, 3])
  })

  it('asks a key once per session and knows it afterwards (`now`)', async () => {
    const fetchBatch = vi.fn(async (keys: string[]) => keys.map(() => jpegBlob()))
    const loader = createPreviewLoader({ fetchBatch, objectUrl: url, windowMs: 0 })
    expect(loader.now('a')).toBeNull()
    const first = await loader.load('a')
    await loader.load('a')
    await loader.load('a')
    expect(fetchBatch).toHaveBeenCalledTimes(1)
    expect(loader.now('a')).toBe(first)
  })

  it('does not remember a failure: a later ask goes out again', async () => {
    const fetchBatch = vi.fn<(keys: string[]) => Promise<(Blob | null)[]>>()
    fetchBatch.mockRejectedValueOnce(new Error('offline'))
    fetchBatch.mockResolvedValueOnce([null])
    fetchBatch.mockResolvedValueOnce([jpegBlob()])
    const loader = createPreviewLoader({ fetchBatch, objectUrl: url, windowMs: 0 })
    expect(await loader.load('a')).toBeNull()
    expect(await loader.load('a')).toBeNull()
    expect(await loader.load('a')).toBe(url(jpegBlob()))
    expect(fetchBatch).toHaveBeenCalledTimes(3)
  })

  it('serves a kept preview without calling, and keeps a fetched one', async () => {
    const kept = new Map<string, Blob>([['old', jpegBlob()]])
    const store: PreviewStore = {
      get: async (key) => kept.get(key) ?? null,
      put: async (key, blob) => void kept.set(key, blob),
    }
    const fetchBatch = vi.fn(async (keys: string[]) => keys.map(() => jpegBlob()))
    const loader = createPreviewLoader({ fetchBatch, store, objectUrl: url, windowMs: 0 })
    expect(await loader.load('old')).toBe(url(jpegBlob()))
    expect(fetchBatch).not.toHaveBeenCalled()
    await loader.load('new')
    expect(fetchBatch).toHaveBeenCalledWith(['new'])
    expect(kept.has('new')).toBe(true)
  })
})

/** A Cache Storage in memory, as much as previewImages.ts uses. */
function fakeStorage() {
  const caches = new Map<string, Map<string, Response>>()
  const storage: CacheStorageSlice = {
    async open(name) {
      const cache = caches.get(name) ?? new Map<string, Response>()
      caches.set(name, cache)
      return {
        match: async (request) => cache.get(request)?.clone(),
        put: async (request, response) => void cache.set(request, response),
        keys: async () => [...cache.keys()].map((address) => ({ url: address })),
        delete: async (request) => cache.delete(typeof request === 'string' ? request : request.url),
      }
    },
    delete: async (name) => caches.delete(name),
  }
  return { storage, caches }
}

describe('the on-device store', () => {
  it('keeps a preview and gives it back', async () => {
    const { storage } = fakeStorage()
    const store = cachePreviewStore(storage)!
    expect(await store.get('https://x/y.jpg')).toBeNull()
    await store.put('https://x/y.jpg', jpegBlob())
    const back = await store.get('https://x/y.jpg')
    expect(back?.size).toBe(JPEG.length)
  })

  it('lets a preview go after a month', async () => {
    const { storage } = fakeStorage()
    let now = 1_000
    const store = cachePreviewStore(storage, () => now)!
    await store.put('k', jpegBlob())
    now += PREVIEW_MAX_AGE_MS - 1
    expect(await store.get('k')).not.toBeNull()
    now += 2
    expect(await store.get('k')).toBeNull()
  })

  it('keeps at most PREVIEW_ENTRIES, the newest', async () => {
    const { storage, caches } = fakeStorage()
    const store = cachePreviewStore(storage)!
    for (let n = 0; n < PREVIEW_ENTRIES + 5; n++) await store.put(`k${n}`, jpegBlob())
    expect(caches.get(PREVIEW_CACHE)?.size).toBe(PREVIEW_ENTRIES)
    expect(await store.get('k0')).toBeNull()
    expect(await store.get(`k${PREVIEW_ENTRIES + 4}`)).not.toBeNull()
  })

  it('is nothing without a Cache Storage, and a broken one is a miss', async () => {
    expect(cachePreviewStore(undefined)).toBeUndefined()
    const broken = cachePreviewStore({
      open: async () => {
        throw new Error('no')
      },
      delete: async () => false,
    })!
    expect(await broken.get('k')).toBeNull()
    await expect(broken.put('k', jpegBlob())).resolves.toBeUndefined()
  })

  it('is emptied on sign-out', async () => {
    const { storage, caches } = fakeStorage()
    await cachePreviewStore(storage)!.put('k', jpegBlob())
    await clearPreviewCache(storage)
    expect(caches.has(PREVIEW_CACHE)).toBe(false)
    await expect(clearPreviewCache(undefined)).resolves.toBeUndefined()
  })
})

/** A client whose `functions.invoke` answers from a table by function name. */
function fakeClient(answer: (name: string, options: { body?: unknown; method?: string }) => { data?: unknown; error?: unknown }) {
  const invoke = vi.fn(async (name: string, options: { body?: unknown; method?: string } = {}) => {
    const out = answer(name, options)
    return { data: out.data ?? null, error: out.error ?? null }
  })
  return { client: { functions: { invoke } } as unknown as SupabaseClient, invoke }
}

describe('the searches use the batch call', () => {
  it('asks the covers of a list with one call to `books`', async () => {
    const { client, invoke } = fakeClient((_, { body }) => ({
      data: { covers: (body as { covers: string[] }).covers.map(() => toBase64(JPEG)) },
    }))
    const books = createBookSearch(client)
    const got = await Promise.all(['https://a/1.jpg', 'https://a/2.jpg', 'https://a/3.jpg'].map((u) => books.cover(u)))
    expect(got.every((g) => typeof g === 'string')).toBe(true)
    expect(invoke).toHaveBeenCalledTimes(1)
    expect(invoke.mock.calls[0]![0]).toBe('books')
    expect(invoke.mock.calls[0]![1]).toEqual({ body: { covers: ['https://a/1.jpg', 'https://a/2.jpg', 'https://a/3.jpg'] } })
    expect(books.coverNow('https://a/2.jpg')).toBe(got[1])
  })

  it('asks the posters of a list with one call to `screens`', async () => {
    const { client, invoke } = fakeClient((_, { body }) => ({
      data: { posters: (body as { posters: string[] }).posters.map((_p, n) => (n === 1 ? null : toBase64(JPEG))) },
    }))
    const screens = createScreenSearch(client)
    const got = await Promise.all(['/a.jpg', '/b.jpg'].map((p) => screens.poster(p)))
    expect(invoke).toHaveBeenCalledTimes(1)
    expect(invoke.mock.calls[0]![1]).toEqual({ body: { posters: ['/a.jpg', '/b.jpg'], size: 'w154' } })
    expect(got[0]).toEqual(expect.any(String))
    expect(got[1]).toBeNull()
  })

  it('falls back to one call per cover when the function has no batch yet', async () => {
    const { client, invoke } = fakeClient((name, { method }) =>
      method === 'GET' ? { data: new Blob([JPEG]) } : { data: { items: [] } },
    )
    const books = createBookSearch(client)
    const got = await Promise.all(['https://a/1.jpg', 'https://a/2.jpg'].map((u) => books.cover(u)))
    expect(got.every((g) => typeof g === 'string')).toBe(true)
    // One batch try, then one GET each.
    expect(invoke).toHaveBeenCalledTimes(3)
    expect(invoke.mock.calls.slice(1).map(([name]) => name)).toEqual([
      'books?cover=https%3A%2F%2Fa%2F1.jpg',
      'books?cover=https%3A%2F%2Fa%2F2.jpg',
    ])
  })

  it('has no cover for a failed call and asks again next time', async () => {
    let fail = true
    const { client, invoke } = fakeClient(() => (fail ? { error: new Error('boom') } : { data: { covers: [toBase64(JPEG)] } }))
    const books = createBookSearch(client)
    expect(await books.cover('https://a/1.jpg')).toBeNull()
    fail = false
    expect(await books.cover('https://a/1.jpg')).toEqual(expect.any(String))
    expect(invoke).toHaveBeenCalledTimes(2)
  })
})
