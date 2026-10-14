import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import { describe, expect, it, vi } from 'vitest'

// The service worker's push code (#18, web/public/push-sw.js), run as the
// worker would run it: once with a bare `self` for its pure part, once with a
// stand-in worker scope for the two listeners. No stack needed.

const source = readFileSync(fileURLToPath(new URL('../public/push-sw.js', import.meta.url)), 'utf8')
const ORIGIN = 'https://app.bookretreats-with-nina.com'

type Pure = {
  notificationFromPush(raw: unknown): { title: string; options: Record<string, unknown> & { data: { url: string } } }
  urlForClick(data: unknown, origin: string): string
  clickAction(data: unknown, clients: unknown[], origin: string): { type: string; url?: string; client?: unknown; message?: unknown }
  OPEN_MESSAGE: string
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
      url: '/inbox/0b8a7b0c-1111-4222-8333-444455556666',
      tag: 'chat:0b8a7b0c-1111-4222-8333-444455556666',
    })
    expect(n).toEqual({
      title: 'Neue Nachricht',
      options: {
        body: 'Ida hat dir geschrieben.',
        tag: 'chat:0b8a7b0c-1111-4222-8333-444455556666',
        icon: '/icon-192.png',
        badge: '/badge-96.png',
        data: { url: '/inbox/0b8a7b0c-1111-4222-8333-444455556666' },
      },
    })
  })

  it('a Feed push opens the post', () => {
    const n = notificationFromPush({
      kind: 'feed_comment',
      title: 'Neuer Kommentar',
      body: 'Anna hat deinen Beitrag kommentiert.',
      url: '/feed/5b1f3c2a-1111-4222-8333-444455556666',
      tag: 'post:5b1f3c2a-1111-4222-8333-444455556666',
    })
    expect(n.options.data.url).toBe('/feed/5b1f3c2a-1111-4222-8333-444455556666')
    expect(n.options.tag).toBe('post:5b1f3c2a-1111-4222-8333-444455556666')
  })

  it('always shows something, whatever arrived (Safari drops a web app that stays silent)', () => {
    for (const raw of [null, undefined, '', 'kein JSON', 42, {}]) {
      const n = notificationFromPush(raw)
      expect(n.title).toBe('Bookretreats')
      expect(n.options.body).toBe('Es gibt Neues für dich.')
      expect(n.options.data.url).toBe('/inbox')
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
  function worker(windows: Array<{ url: string; focused: boolean }>) {
    const listeners: Record<string, (event: unknown) => void> = {}
    const shown: unknown[] = []
    const opened: string[] = []
    const posted: unknown[] = []
    const clients = windows.map((w) => ({
      ...w,
      focus: vi.fn(async function (this: unknown) {
        return this
      }),
      postMessage: (m: unknown) => posted.push(m),
    }))
    const self = {
      location: { origin: ORIGIN },
      registration: { showNotification: async (title: string, options: unknown) => void shown.push({ title, options }) },
      addEventListener: (type: string, fn: (event: unknown) => void) => void (listeners[type] = fn),
      clients: {
        matchAll: async () => clients,
        openWindow: async (url: string) => void opened.push(url),
      },
    }
    runInNewContext(source, { self, URL })
    async function fire(type: string, event: Record<string, unknown>) {
      let work: Promise<unknown> = Promise.resolve()
      listeners[type]!({ ...event, waitUntil: (p: Promise<unknown>) => void (work = p) })
      await work
    }
    return { fire, shown, opened, posted, clients }
  }

  it('push shows the notification', async () => {
    const w = worker([])
    const payload = { title: 'Anfrage angenommen', body: 'Ida hat deine Anfrage angenommen.', url: '/inbox/x', tag: 'chat:x' }
    await w.fire('push', { data: { json: () => payload } })
    expect(w.shown).toEqual([
      {
        title: 'Anfrage angenommen',
        options: expect.objectContaining({ body: 'Ida hat deine Anfrage angenommen.', tag: 'chat:x', data: { url: '/inbox/x' } }),
      },
    ])
  })

  it('a tap with the app closed opens it at the chat', async () => {
    const w = worker([])
    const close = vi.fn()
    await w.fire('notificationclick', { notification: { close, data: { url: '/inbox/x' } } })
    expect(close).toHaveBeenCalled()
    expect(w.opened).toEqual([`${ORIGIN}/inbox/x`])
  })

  it('a tap with the app open focuses it and sends it to the chat', async () => {
    const w = worker([{ url: `${ORIGIN}/karte`, focused: false }])
    await w.fire('notificationclick', { notification: { close: () => {}, data: { url: '/inbox/x' } } })
    expect(w.clients[0]!.focus).toHaveBeenCalled()
    expect(w.posted).toEqual([{ type: 'trappist:push-open', url: '/inbox/x' }])
    expect(w.opened).toEqual([])
  })
})
