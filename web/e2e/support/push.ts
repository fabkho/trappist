import type { Page } from '@playwright/test'

/**
 * The browser's push side, stood in for before the app starts (#18): the dev
 * server registers no service worker, and WebKit under Playwright cannot be
 * asked for a real permission or a push service. Everything the app touches
 * (`Notification`, `PushManager`, `navigator.serviceWorker`, the standalone
 * display mode) is replaced; the database behind it is the real one.
 *
 * `window.__push` lets a test read what happened: how often the browser was
 * asked, the current subscription's endpoint, how often one was unsubscribed.
 */
export type PushStub = {
  /** PushManager, Notification and a service worker exist (iOS 16.4+ in the home-screen app, Android, desktop). */
  supported?: boolean
  /** Started from the home screen. The flows run with an iPhone's user agent. */
  standalone?: boolean
  permission?: NotificationPermission
  /** What the "Allow?" question answers. */
  answer?: NotificationPermission
}

export async function stubPush(page: Page, stub: PushStub = {}): Promise<void> {
  const options = { supported: true, standalone: true, permission: 'default', answer: 'granted', ...stub }
  await page.addInitScript((o) => {
    type Sub = {
      endpoint: string
      options: { applicationServerKey: ArrayBuffer }
      toJSON(): unknown
      unsubscribe(): Promise<boolean>
    }
    type Saved = { endpoint: string; keys: { p256dh: string; auth: string }; key: number[] }
    // Kept in sessionStorage, so the browser remembers across reloads as a real one does.
    const STORE = '__pushStub'
    const saved = JSON.parse(sessionStorage.getItem(STORE) ?? 'null') as
      | { asked: number; unsubscribed: number; permission: NotificationPermission; sub: Saved | null }
      | null
    const state = {
      asked: saved?.asked ?? 0,
      unsubscribed: saved?.unsubscribed ?? 0,
      permission: saved?.permission ?? o.permission,
      sub: saved?.sub ?? null,
      get endpoint() {
        return this.sub?.endpoint ?? null
      },
    }
    const persist = () =>
      sessionStorage.setItem(
        STORE,
        JSON.stringify({ asked: state.asked, unsubscribed: state.unsubscribed, permission: state.permission, sub: state.sub }),
      )
    ;(window as unknown as { __push: typeof state }).__push = state
    const w = window as unknown as Record<string, unknown>

    const realMatchMedia = window.matchMedia.bind(window)
    window.matchMedia = (query: string) =>
      query.includes('display-mode: standalone')
        ? ({ matches: o.standalone, media: query, addEventListener() {}, removeEventListener() {} } as unknown as MediaQueryList)
        : realMatchMedia(query)

    if (!o.supported) {
      delete w.PushManager
      delete w.Notification
      return
    }

    const b64 = (n: number) => {
      const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
      let out = ''
      for (let i = 0; i < n; i++) out += chars[Math.floor(Math.random() * 64)]
      return out
    }
    const asSub = (s: Saved): Sub => ({
      endpoint: s.endpoint,
      options: { applicationServerKey: new Uint8Array(s.key).buffer },
      toJSON: () => ({ endpoint: s.endpoint, keys: s.keys }),
      async unsubscribe() {
        if (state.sub?.endpoint === s.endpoint) state.sub = null
        state.unsubscribed++
        persist()
        return true
      },
    })
    const pushManager = {
      async getSubscription() {
        return state.sub ? asSub(state.sub) : null
      },
      async subscribe({ applicationServerKey }: { applicationServerKey: Uint8Array }) {
        if (state.permission !== 'granted') throw new DOMException('Not allowed', 'NotAllowedError')
        state.sub = {
          endpoint: `https://push.example.test/e2e/${crypto.randomUUID()}`,
          keys: { p256dh: b64(87), auth: b64(22) },
          key: Array.from(applicationServerKey),
        }
        persist()
        return asSub(state.sub)
      },
    }

    w.PushManager = function PushManager() {}
    w.Notification = {
      get permission() {
        return state.permission
      },
      async requestPermission() {
        state.asked++
        state.permission = o.answer as NotificationPermission
        persist()
        return state.permission
      },
    }
    const registration = { pushManager }
    Object.defineProperty(Navigator.prototype, 'serviceWorker', {
      configurable: true,
      get: () => ({
        ready: Promise.resolve(registration),
        getRegistration: async () => registration,
        register: async () => registration,
        addEventListener() {},
        removeEventListener() {},
      }),
    })
  }, options)
}

/** What the stub saw, read from the page. */
export async function pushSeen(page: Page): Promise<{ asked: number; unsubscribed: number; endpoint: string | null }> {
  return page.evaluate(() => {
    const s = (window as unknown as { __push: { asked: number; unsubscribed: number; endpoint: string | null } }).__push
    return { asked: s.asked, unsubscribed: s.unsubscribed, endpoint: s.endpoint }
  })
}
