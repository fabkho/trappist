import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import { describe, expect, it, vi } from 'vitest'
import { threadOfPath } from '@/utils/pushNotifications'

// The service worker's push code (#18, web/public/push-sw.js), run as the
// worker would run it: once with a bare `self` for its pure part, once with a
// stand-in worker scope for the listeners and the notifications it keeps (an
// iPhone ignores `tag`, so the worker closes a thread's older ones itself;
// WebKit 258922). No stack needed.

const source = readFileSync(fileURLToPath(new URL('../public/push-sw.js', import.meta.url)), 'utf8')
const ORIGIN = 'https://app.bookretreats-with-nina.com'
const CONV = '0b8a7b0c-1111-4222-8333-444455556666'
const POST = '5b1f3c2a-1111-4222-8333-444455556666'

type Options = Record<string, unknown> & { data: { url: string; thread: string; kind: string; count: number } }

type Pure = {
  notificationFromPush(raw: unknown): { title: string; options: Options }
  urlForClick(data: unknown, origin: string): string
  clickAction(data: unknown, clients: unknown[], origin: string): { type: string; url?: string; client?: unknown; message?: unknown }
  threadOf(tag: unknown): string
  threadOfNotification(notification: unknown): string
  notificationsOfThread(notifications: unknown[], thread: string): unknown[]
  countedTitle(kind: string, count: number): string | null
  LIST_WAIT_MS: number
  OPEN_MESSAGE: string
  SHOWN_MESSAGE: string
  CLEAR_MESSAGE: string
}

function pure(): Pure {
  const self: Record<string, unknown> = {}
  runInNewContext(source, { self, URL })
  return self.trappistPush as Pure
}

describe('a push → the notification', () => {
  const { notificationFromPush } = pure()

  it('shows what the function sent, with the app icon and where a tap leads', () => {
    const n = notificationFromPush({
      kind: 'message',
      title: 'Neue Nachricht',
      body: 'Ida hat dir geschrieben.',
      url: `/inbox/${CONV}`,
      tag: `chat:${CONV}`,
    })
    expect(n).toEqual({
      title: 'Neue Nachricht',
      options: {
        body: 'Ida hat dir geschrieben.',
        tag: `chat:${CONV}`,
        icon: '/icon-192.png',
        badge: '/badge-96.png',
        // The tag is the platform's; the thread and the kind are what the worker counts and closes by.
        data: { url: `/inbox/${CONV}`, thread: `chat:${CONV}`, kind: 'message', count: 1 },
      },
    })
  })

  it('a Feed push opens the post, and a reaction about it is the same thread', () => {
    const n = notificationFromPush({
      kind: 'feed_comment',
      title: 'Neuer Kommentar',
      body: 'Anna hat deinen Beitrag kommentiert.',
      url: `/feed/${POST}`,
      tag: `post:${POST}`,
    })
    expect(n.options.data.url).toBe(`/feed/${POST}`)
    expect(n.options.tag).toBe(`post:${POST}`)
    expect(n.options.data.thread).toBe(`post:${POST}`)
    expect(notificationFromPush({ kind: 'feed_reaction', url: `/feed/${POST}`, tag: `react:${POST}` }).options.data.thread).toBe(
      `post:${POST}`,
    )
  })

  it('always shows something, whatever arrived (Safari drops a web app that stays silent)', () => {
    for (const raw of [null, undefined, '', 'kein JSON', 42, {}]) {
      const n = notificationFromPush(raw)
      expect(n.title).toBe('Bookretreats')
      expect(n.options.body).toBe('Es gibt Neues für dich.')
      expect(n.options.data.url).toBe('/inbox')
      expect(n.options.data.thread).toBe('trappist')
    }
    expect(notificationFromPush('{"title":"Neue Anfrage","body":"Mia möchte sich mit dir verbinden."}').title).toBe(
      'Neue Anfrage',
    )
  })

  it('never leads outside the app', () => {
    for (const url of ['https://example.com/', '//example.com/x', 'javascript:alert(1)', '/inbox x']) {
      expect(notificationFromPush({ title: 'x', body: 'y', url }).options.data.url).toBe('/inbox')
    }
  })
})

describe('the thread of a push', () => {
  const { threadOf, threadOfNotification, notificationsOfThread, countedTitle } = pure()

  it('is the chat, or the post with everything about it', () => {
    expect(threadOf(`chat:${CONV}`)).toBe(`chat:${CONV}`)
    expect(threadOf(`post:${POST}`)).toBe(`post:${POST}`)
    expect(threadOf(`react:${POST}`)).toBe(`post:${POST}`)
    expect(threadOf(`poll:${POST}`)).toBe(`post:${POST}`)
    // What has no such thing keeps its tag: a request, an announcement, a friend's post, the Orga's mail news.
    for (const tag of ['request', 'pinned', 'friend-post', 'orga_mail_cap']) expect(threadOf(tag)).toBe(tag)
    expect(threadOf(undefined)).toBe('trappist')
    expect(threadOf('react:')).toBe('react:')
  })

  it('reads what the worker wrote into the notification, and an older one by its tag', () => {
    expect(threadOfNotification({ data: { thread: 'chat:x' }, tag: 'chat:y' })).toBe('chat:x')
    expect(threadOfNotification({ data: { url: '/inbox/x' }, tag: `react:${POST}` })).toBe(`post:${POST}`)
    expect(threadOfNotification({})).toBe('trappist')
  })

  it('knows which of the shown notifications belong to it', () => {
    const shown = [
      { tag: 'chat:x', data: { thread: 'chat:x' } },
      { tag: 'chat:y', data: { thread: 'chat:y' } },
      // One from before the threads: its tag says it.
      { tag: `post:${POST}` },
      { tag: `react:${POST}`, data: { thread: `post:${POST}` } },
    ]
    expect(notificationsOfThread(shown, 'chat:x')).toEqual([shown[0]])
    expect(notificationsOfThread(shown, `post:${POST}`)).toEqual([shown[2], shown[3]])
    expect(notificationsOfThread(shown, 'request')).toEqual([])
    expect(notificationsOfThread(undefined, 'chat:x')).toEqual([])
  })

  it('counts only what is the same news, and only from the second one on', () => {
    expect(countedTitle('message', 1)).toBeNull()
    expect(countedTitle('message', 3)).toBe('3 neue Nachrichten')
    expect(countedTitle('feed_comment', 2)).toBe('2 neue Kommentare')
    expect(countedTitle('feed_reply', 5)).toBe('5 neue Kommentare')
    // A reaction, a request or an announcement says what it is, however many there are.
    for (const kind of ['feed_reaction', 'request', 'feed_pinned']) expect(countedTitle(kind, 4)).toBeNull()
  })

  it('the app builds the same keys for the screen it opens', () => {
    expect(threadOf(`chat:${CONV}`)).toBe(threadOfPath(`/friends/${CONV}`))
    expect(threadOf(`chat:${CONV}`)).toBe(threadOfPath(`/inbox/${CONV}`))
    expect(threadOf(`post:${POST}`)).toBe(threadOfPath(`/feed/${POST}`))
  })
})

describe('a tap → where it goes', () => {
  const { clickAction, urlForClick, OPEN_MESSAGE } = pure()
  const chat = { url: '/inbox/abc' }

  it('opens the app at the path when no window of it is open', () => {
    expect(clickAction(chat, [], ORIGIN)).toEqual({ type: 'open', url: `${ORIGIN}/inbox/abc` })
    expect(clickAction(chat, [{ url: 'https://example.com/', focused: true }], ORIGIN).type).toBe('open')
    expect(urlForClick({ url: 'https://evil.test/' }, ORIGIN)).toBe(`${ORIGIN}/inbox`)
  })

  it('takes an open window of the app, the focused one first, and tells it where to go', () => {
    const back = { url: `${ORIGIN}/karte`, focused: false }
    const front = { url: `${ORIGIN}/profil`, focused: true }
    const action = clickAction(chat, [back, front], ORIGIN)
    expect(action.client).toBe(front)
    expect(action.message).toEqual({ type: OPEN_MESSAGE, url: '/inbox/abc' })
    expect(clickAction(chat, [back], ORIGIN).client).toBe(back)
  })
})

describe('the listeners', () => {
  type ShownIn = { tag?: string; data?: Record<string, unknown> }

  /** The worker's scope, with the notifications it has shown kept in `live` as a real one keeps them. */
  function worker(
    windows: Array<{ url: string; focused: boolean }> = [],
    already: ShownIn[] = [],
    { noList = false, hangingList = false }: { noList?: boolean; hangingList?: boolean } = {},
  ) {
    const listeners: Record<string, (event: unknown) => void> = {}
    const shown: Array<{ title: string; options: Record<string, unknown> }> = []
    const opened: string[] = []
    const posted: unknown[] = []
    /** What the worker closed, by tag. */
    const closed: string[] = []
    const live: Array<{ tag?: string; data?: Record<string, unknown>; close: () => void }> = []
    function keep(one: ShownIn) {
      const entry = {
        tag: one.tag,
        data: one.data,
        close: () => {
          closed.push(String(one.tag))
          const at = live.indexOf(entry)
          if (at >= 0) live.splice(at, 1)
        },
      }
      live.push(entry)
      return entry
    }
    already.forEach(keep)
    const clients = windows.map((w) => ({
      ...w,
      focus: vi.fn(async function (this: unknown) {
        return this
      }),
      postMessage: (m: unknown) => posted.push(m),
    }))
    const self = {
      location: { origin: ORIGIN },
      registration: {
        showNotification: async (title: string, options: Record<string, unknown>) => {
          shown.push({ title, options })
          keep({ tag: options.tag as string, data: options.data as Record<string, unknown> })
        },
        getNotifications: async () => {
          if (noList) throw new Error('keine Liste')
          if (hangingList) return new Promise(() => {})
          return [...live]
        },
      },
      addEventListener: (type: string, fn: (event: unknown) => void) => void (listeners[type] = fn),
      clients: {
        matchAll: async () => clients,
        openWindow: async (url: string) => void opened.push(url),
      },
    }
    runInNewContext(source, { self, URL, setTimeout, clearTimeout })
    async function fire(type: string, event: Record<string, unknown>) {
      let work: Promise<unknown> = Promise.resolve()
      listeners[type]!({ ...event, waitUntil: (p: Promise<unknown>) => void (work = p) })
      await work
    }
    /** A message from a window (`plugins/push.client.ts`). */
    async function message(data: unknown) {
      let work: Promise<unknown> = Promise.resolve()
      listeners['message']!({ data, waitUntil: (p: Promise<unknown>) => void (work = p) })
      await work
    }
    return { fire, message, shown, opened, posted, closed, clients, live }
  }

  const push = (over: Record<string, unknown> = {}) => ({
    data: {
      json: () => ({ kind: 'message', title: 'Neue Nachricht', body: 'Ida hat dir geschrieben.', url: '/inbox/x', tag: 'chat:x', ...over }),
    },
  })

  it('push shows the notification', async () => {
    const w = worker()
    await w.fire('push', { data: { json: () => ({ kind: 'accept', title: 'Anfrage angenommen', body: 'Ida hat deine Anfrage angenommen.', url: '/inbox/x', tag: 'chat:x' }) } })
    expect(w.shown).toEqual([
      {
        title: 'Anfrage angenommen',
        options: expect.objectContaining({
          body: 'Ida hat deine Anfrage angenommen.',
          tag: 'chat:x',
          data: { url: '/inbox/x', thread: 'chat:x', kind: 'accept', count: 1 },
        }),
      },
    ])
    expect(w.closed).toEqual([])
  })

  it('keeps one notification per chat, whatever the platform does with the tag', async () => {
    const w = worker()
    await w.fire('push', push({ body: 'Ida hat dir geschrieben.' }))
    await w.fire('push', push({ body: 'Ida hat dir ein Foto geschickt.' }))
    await w.fire('push', push({ body: 'Ida hat dir geschrieben.' }))
    expect(w.shown.map((one) => one.title)).toEqual(['Neue Nachricht', '2 neue Nachrichten', '3 neue Nachrichten'])
    // What the newest one stands for, so the next push of the thread can count on from here.
    expect(w.shown.at(-1)!.options.data).toEqual({ url: '/inbox/x', thread: 'chat:x', kind: 'message', count: 3 })
    // The two older ones of the thread are gone: the newest sentence is the one on her phone.
    expect(w.closed).toEqual(['chat:x', 'chat:x'])
    expect(w.live.length).toBe(1)
    expect(w.shown.at(-1)!.options.body).toBe('Ida hat dir geschrieben.')
  })

  it('replaces what is about the same post, and leaves another thread alone', async () => {
    const w = worker(
      [],
      [
        { tag: `post:${POST}`, data: { thread: `post:${POST}`, kind: 'feed_comment', url: `/feed/${POST}` } },
        { tag: 'chat:y', data: { thread: 'chat:y', kind: 'message', url: '/inbox/y' } },
      ],
    )
    await w.fire('push', {
      data: {
        json: () => ({
          kind: 'feed_reaction',
          title: 'Neue Reaktion',
          body: 'Anna hat auf deinen Beitrag reagiert.',
          url: `/feed/${POST}`,
          tag: `react:${POST}`,
        }),
      },
    })
    // One notification per post, but it says what the newest news is (a reaction is not a comment to count).
    expect(w.shown.map((one) => one.title)).toEqual(['Neue Reaktion'])
    expect(w.closed).toEqual([`post:${POST}`])
    expect(w.live.map((one) => one.tag)).toEqual(['chat:y', `react:${POST}`])
  })

  it('counts a post\'s comments', async () => {
    const w = worker([], [{ tag: `post:${POST}`, data: { thread: `post:${POST}`, kind: 'feed_comment', url: `/feed/${POST}` } }])
    await w.fire('push', {
      data: {
        json: () => ({ kind: 'feed_reply', title: 'Neue Antwort', body: 'Anna hat dir geantwortet.', url: `/feed/${POST}`, tag: `post:${POST}` }),
      },
    })
    // A reply is a comment like the one before it: the newer notification counts both.
    expect(w.shown.map((one) => one.title)).toEqual(['2 neue Kommentare'])
  })

  it('shows the notification even where the browser keeps no list of them', async () => {
    const w = worker([], [], { noList: true })
    await w.fire('push', push())
    expect(w.shown.map((one) => one.title)).toEqual(['Neue Nachricht'])
  })

  it('shows the notification even where that list never comes', async () => {
    vi.useFakeTimers()
    try {
      const w = worker([], [], { hangingList: true })
      const work = w.fire('push', push())
      await vi.advanceTimersByTimeAsync(pure().LIST_WAIT_MS)
      await work
      // Late rather than never: Safari drops a web app that takes a push without showing one.
      expect(w.shown.map((one) => one.title)).toEqual(['Neue Nachricht'])
    } finally {
      vi.useRealTimers()
    }
  })

  it('says which thread it showed, so a window looking at it can have it closed', async () => {
    const w = worker([{ url: `${ORIGIN}/friends/x`, focused: true }])
    await w.fire('push', push())
    expect(w.posted).toEqual([{ type: 'trappist:push-shown', thread: 'chat:x' }])
  })

  it('a tap with the app closed opens it at the chat, and takes the thread\'s others with it', async () => {
    const w = worker(
      [],
      [
        { tag: 'chat:x', data: { thread: 'chat:x', kind: 'message', url: '/inbox/x' } },
        { tag: 'chat:y', data: { thread: 'chat:y', kind: 'message', url: '/inbox/y' } },
      ],
    )
    const close = vi.fn()
    await w.fire('notificationclick', {
      notification: { close, data: { url: '/inbox/x', thread: 'chat:x', kind: 'message' } },
    })
    expect(close).toHaveBeenCalled()
    expect(w.opened).toEqual([`${ORIGIN}/inbox/x`])
    // An iPhone leaves them all there (WebKit 258922): the rest of this thread goes with the tap.
    expect(w.closed).toEqual(['chat:x'])
    expect(w.live.map((one) => one.tag)).toEqual(['chat:y'])
  })

  it('a tap with the app open focuses it and sends it to the chat', async () => {
    const w = worker([{ url: `${ORIGIN}/karte`, focused: false }])
    await w.fire('notificationclick', { notification: { close: () => {}, data: { url: '/inbox/x' } } })
    expect(w.clients[0]!.focus).toHaveBeenCalled()
    expect(w.posted).toEqual([{ type: 'trappist:push-open', url: '/inbox/x' }])
    expect(w.opened).toEqual([])
  })

  it('closes what she has read when the app says so', async () => {
    const w = worker(
      [],
      [
        { tag: 'chat:x', data: { thread: 'chat:x', kind: 'message', url: '/inbox/x' } },
        { tag: 'chat:y', data: { thread: 'chat:y', kind: 'message', url: '/inbox/y' } },
        { tag: `post:${POST}`, data: { thread: `post:${POST}`, kind: 'feed_comment', url: `/feed/${POST}` } },
      ],
    )
    await w.message({ type: 'trappist:push-clear', threads: ['chat:x'] })
    expect(w.closed).toEqual(['chat:x'])
    expect(w.live.map((one) => one.tag)).toEqual(['chat:y', `post:${POST}`])
    // Everything else — another message, an empty list — is not a clear.
    await w.message({ type: 'trappist:push-open', url: '/inbox/x' })
    await w.message({ type: 'trappist:push-clear', threads: [] })
    await w.message(undefined)
    expect(w.closed).toEqual(['chat:x'])
  })
})
