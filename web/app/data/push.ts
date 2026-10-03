import type { SupabaseClient } from '@supabase/supabase-js'
import { failed, loaded, type Loaded } from './result'
import { translateProfileError } from './profile'

// ---------------------------------------------------------------------- types

/**
 * Push notifications on this device (#18), as Einstellungen shows them:
 *
 * - `unconfigured` the app has no VAPID key (NUXT_PUBLIC_VAPID_PUBLIC_KEY empty): nothing is shown
 * - `install`      an iPhone or iPad outside the home-screen app: Safari has push only in the installed app
 * - `unsupported`  this browser cannot receive push at all
 * - `blocked`      she (or the browser) said no; only the browser's settings can undo it
 * - `off`          possible, not switched on here: the button asks
 * - `on`           this device is subscribed, for her
 */
export type PushState = 'unconfigured' | 'install' | 'unsupported' | 'blocked' | 'off' | 'on'

/** What a push subscription hands the server (`PushSubscription.toJSON()`). */
export type SubscriptionJson = { endpoint?: string; keys?: Record<string, string | undefined> }

/** The parts of a browser `PushSubscription` this module uses. */
export interface BrowserSubscription {
  readonly endpoint: string
  readonly options?: { readonly applicationServerKey: ArrayBuffer | null }
  toJSON(): SubscriptionJson
  unsubscribe(): Promise<boolean>
}

/** The parts of a `PushManager` this module uses. */
export interface BrowserPushManager {
  getSubscription(): Promise<BrowserSubscription | null>
  subscribe(options: { userVisibleOnly: true; applicationServerKey: Uint8Array }): Promise<BrowserSubscription>
}

/**
 * What the browser offers for push. The app passes `browserPushPlatform()`;
 * the tests a stand-in, so all of this runs in plain Node.
 */
export interface PushPlatform {
  /** A service worker, `PushManager` and `Notification` are all there. */
  supported: boolean
  /** iPhone or iPad, not in the home-screen app (where Safari has no push). */
  needsInstall: boolean
  permission(): NotificationPermission
  requestPermission(): Promise<NotificationPermission>
  /** The push manager of the service worker that controls the app; null without one. */
  pushManager(): Promise<BrowserPushManager | null>
  userAgent: string
}

/** Where a device remembers, per member, that she switched push on here (`localStorage`). */
export type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

// ------------------------------------------------------------------- the copy

/** The sentences the calls below can fail with (German, "du"). */
export const PUSH_ERRORS = {
  failed: 'Benachrichtigungen ließen sich nicht einschalten. Bitte versuch es noch einmal.',
  noWorker: 'Benachrichtigungen gehen erst, wenn die App einmal ganz geladen ist. Bitte öffne sie neu und versuch es noch einmal.',
} as const

// ------------------------------------------------------------ the browser side

/** iPhone, iPod, or an iPad (which may call itself a Mac). */
export function isIos(userAgent: string, platform = '', maxTouchPoints = 0): boolean {
  return /iPad|iPhone|iPod/.test(userAgent) || (platform === 'MacIntel' && maxTouchPoints > 1)
}

/** Started from the home screen (an installed app), not in a browser tab. */
export function isStandalone(win: { matchMedia?: (q: string) => { matches: boolean }; navigator?: unknown }): boolean {
  const nav = win.navigator as { standalone?: boolean } | undefined
  return Boolean(win.matchMedia?.('(display-mode: standalone)').matches || nav?.standalone === true)
}

/** How long to wait for the service worker before giving up (it never comes in dev). */
const WORKER_WAIT_MS = 10_000

/** The real browser. Only call it in the browser. */
export function browserPushPlatform(): PushPlatform {
  const win = globalThis as unknown as Window & typeof globalThis
  const nav = win.navigator as Navigator & { standalone?: boolean }
  const supported = 'serviceWorker' in nav && 'PushManager' in win && 'Notification' in win
  const ios = isIos(nav.userAgent, nav.platform, nav.maxTouchPoints)
  return {
    supported,
    needsInstall: ios && !isStandalone(win),
    permission: () => (supported ? win.Notification.permission : 'default'),
    requestPermission: () => win.Notification.requestPermission(),
    async pushManager() {
      if (!('serviceWorker' in nav)) return null
      // The worker that already runs the app answers at once; only a page the
      // worker has not taken over yet waits for it (and not for ever: in dev there is none).
      const now = await nav.serviceWorker.getRegistration().catch(() => undefined)
      if (now?.pushManager) return now.pushManager as unknown as BrowserPushManager
      const registration = await Promise.race([
        nav.serviceWorker.ready,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), WORKER_WAIT_MS)),
      ])
      return (registration?.pushManager as unknown as BrowserPushManager | undefined) ?? null
    },
    userAgent: nav.userAgent,
  }
}

// ------------------------------------------------------------------- helpers

/** The VAPID public key (base64url) as `applicationServerKey` wants it. */
export function applicationServerKey(publicKey: string): Uint8Array {
  const b64 = publicKey.trim().replace(/=+$/, '').replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function sameKey(a: ArrayBuffer | null | undefined, b: Uint8Array): boolean {
  if (!a) return true // A browser that does not say is taken at its word.
  const x = new Uint8Array(a)
  return x.length === b.length && x.every((v, i) => v === b[i])
}

/** The key under which this device remembers her subscription's endpoint. */
export const pushDeviceKey = (memberId: string) => `trappist.push.${memberId}`

// ----------------------------------------------------------------- the calls

export type PushOptions = {
  /** NUXT_PUBLIC_VAPID_PUBLIC_KEY; empty means push is not set up and stays hidden. */
  publicKey: string
  platform: PushPlatform
  storage: KeyValueStorage
  /** Who is signed in on this device. */
  memberId: string
}

/**
 * Push notifications on this device (#18). Framework-free like the rest of
 * `data/`. The database keeps one row per device (`save_push_subscription`,
 * `delete_push_subscription`); the device remembers per member that she
 * switched it on here, so a relaunch confirms her subscription (and a new one
 * the browser made meanwhile) without asking, and another member signing in on
 * the same phone starts with it off.
 */
export function createPush(client: SupabaseClient, options: PushOptions) {
  const { publicKey, platform, storage, memberId } = options
  const key = pushDeviceKey(memberId)
  const remembered = () => storage.getItem(key)

  async function current(): Promise<BrowserSubscription | null> {
    const manager = await platform.pushManager()
    return manager ? manager.getSubscription() : null
  }

  async function save(sub: BrowserSubscription): Promise<string | null> {
    const json = sub.toJSON()
    const { error } = await client.rpc('save_push_subscription', {
      p_endpoint: json.endpoint ?? sub.endpoint,
      p_p256dh: json.keys?.p256dh ?? '',
      p_auth: json.keys?.auth ?? '',
      p_user_agent: platform.userAgent || null,
    })
    return error ? translateProfileError(error.message) : null
  }

  async function forget(endpoint: string): Promise<string | null> {
    const { error } = await client.rpc('delete_push_subscription', { p_endpoint: endpoint })
    return error ? translateProfileError(error.message) : null
  }

  /** The browser's subscription for our key: the one it has, or a new one. */
  async function subscription(manager: BrowserPushManager): Promise<BrowserSubscription> {
    const serverKey = applicationServerKey(publicKey)
    const existing = await manager.getSubscription()
    if (existing && sameKey(existing.options?.applicationServerKey, serverKey)) return existing
    // Made for another key (the key was changed): it cannot be used any more.
    if (existing) await existing.unsubscribe().catch(() => false)
    return manager.subscribe({ userVisibleOnly: true, applicationServerKey: serverKey })
  }

  async function state(): Promise<PushState> {
    if (!publicKey.trim()) return 'unconfigured'
    if (platform.needsInstall) return 'install'
    if (!platform.supported) return 'unsupported'
    const permission = platform.permission()
    if (permission === 'denied') return 'blocked'
    if (permission !== 'granted' || !remembered()) return 'off'
    const sub = await current().catch(() => null)
    return sub ? 'on' : 'off'
  }

  return {
    /** What Einstellungen shows for this device. Asks nothing, changes nothing. */
    state,

    /**
     * "Benachrichtigungen aktivieren": asks the browser (only from a tap: iOS
     * wants a gesture), subscribes, and stores the device for her. A "no" is
     * `blocked`, not an error.
     */
    async enable(): Promise<Loaded<PushState>> {
      if (!publicKey.trim()) return loaded('unconfigured')
      if (platform.needsInstall) return loaded('install')
      if (!platform.supported) return loaded('unsupported')
      let permission = platform.permission()
      if (permission === 'default') permission = await platform.requestPermission().catch(() => 'default' as const)
      if (permission === 'denied') return loaded('blocked')
      if (permission !== 'granted') return loaded('off')
      const manager = await platform.pushManager().catch(() => null)
      if (!manager) return failed(PUSH_ERRORS.noWorker)
      let sub: BrowserSubscription
      try {
        sub = await subscription(manager)
      } catch {
        return failed(PUSH_ERRORS.failed)
      }
      const error = await save(sub)
      if (error) return failed(error)
      storage.setItem(key, sub.endpoint)
      return loaded('on')
    },

    /** "Ausschalten" on this device: the database forgets it, the browser too. */
    async disable(): Promise<Loaded<PushState>> {
      storage.removeItem(key)
      if (!platform.supported || platform.permission() !== 'granted') return loaded(await state())
      const sub = await current().catch(() => null)
      if (!sub) return loaded('off')
      const error = await forget(sub.endpoint)
      // Without the row the device is useless anyway; if the database did not
      // hear of it, the push service's 410 for the dead address clears it later.
      await sub.unsubscribe().catch(() => false)
      return error ? failed(error) : loaded('off')
    },

    /**
     * Signing out: this device's row goes while her session still may delete
     * it, then the browser's subscription. Never fails the sign-out.
     */
    async signOut(): Promise<void> {
      storage.removeItem(key)
      // Without the permission there is no subscription to take along.
      if (!platform.supported || platform.permission() !== 'granted') return
      const sub = await current().catch(() => null)
      if (!sub) return
      await forget(sub.endpoint).catch(() => null)
      await sub.unsubscribe().catch(() => false)
    },

    /** Her account is gone (the rows went with it): the browser forgets too. */
    async forgetLocally(): Promise<void> {
      storage.removeItem(key)
      if (!platform.supported || platform.permission() !== 'granted') return
      const sub = await current().catch(() => null)
      await sub?.unsubscribe().catch(() => false)
    },

    /**
     * On every start while she is signed in: if she switched push on here and
     * the browser still allows it, the subscription is confirmed (last used,
     * and hers if somebody else had it), renewed if the browser dropped or
     * replaced it, and an endpoint that changed is forgotten. Asks nothing.
     */
    async resync(): Promise<PushState> {
      if (!publicKey.trim() || !platform.supported || platform.needsInstall) return state()
      const before = remembered()
      if (!before) return state()
      const permission = platform.permission()
      if (permission === 'denied') {
        // Taken back in the browser's settings: the address is dead.
        storage.removeItem(key)
        await forget(before).catch(() => null)
        return state()
      }
      if (permission !== 'granted') return state()
      const manager = await platform.pushManager().catch(() => null)
      if (!manager) return state()
      try {
        const sub = await subscription(manager)
        if (await save(sub)) return state()
        if (sub.endpoint !== before) await forget(before)
        storage.setItem(key, sub.endpoint)
      } catch {
        // Offline, or the browser refused: tried again on the next start.
      }
      return state()
    },
  }
}

export type PushRepository = ReturnType<typeof createPush>
