import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createPinia, setActivePinia } from 'pinia'
import { ref, computed } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ACTIVATE_WAIT_MS,
  APPLY_INSTALL_WAIT_MS,
  applyUpdate,
  checkForUpdate,
  dueForForegroundCheck,
  findRegistration,
  isOutdated,
  latestBuildUrl,
  parseBuildId,
  reloadApp,
  RELOAD_FALLBACK_MS,
  RELOAD_RETRY_MS,
  whenInstalled,
  within,
  type RegistrationLike,
  type WorkerLike,
} from '../app/utils/appUpdate'
import { useAppUpdateStore } from '../app/stores/appUpdate'

// A new release of the installed app (docs/parity.md, „App-Update“): when the page counts a build as
// outdated, what a look does with the service worker registration, when the one press in Einstellungen may
// install anything at all (only with a waiting worker — `skipWaiting` is off), and the config the whole thing
// rests on. Pure rules with a stand-in registration, no stack.

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')

/** A worker whose state can be driven; `statechange` listeners are kept. */
function worker(state: string): WorkerLike & { move(to: string): void } {
  const listeners = new Set<() => void>()
  const w = {
    state,
    addEventListener: (_: 'statechange', fn: () => void) => void listeners.add(fn),
    removeEventListener: (_: 'statechange', fn: () => void) => void listeners.delete(fn),
    move(to: string) {
      w.state = to
      for (const fn of [...listeners]) fn()
    },
  }
  return w
}

/** A registration that, on `update()`, finds `next` (a worker that is installing, waiting, or nothing). */
function registration(opts: { next?: 'installing' | 'waiting' | null; fails?: boolean; waiting?: boolean } = {}) {
  const reg = {
    waiting: opts.waiting ? worker('installed') : (null as WorkerLike | null),
    installing: null as (WorkerLike & { move(to: string): void }) | null,
    updates: 0,
    async update() {
      reg.updates++
      if (opts.fails) throw new Error('offline')
      if (opts.next === 'waiting') reg.waiting = worker('installed')
      if (opts.next === 'installing') {
        const w = worker('installing')
        reg.installing = w
        // the worker finishes installing a moment later and then waits for her go
        setTimeout(() => {
          reg.waiting = w
          reg.installing = null
          w.move('installed')
        }, 50)
      }
    },
  }
  return reg
}

const deployed = (id: string | null) => async () => id

describe('the build id', () => {
  it('reads the id of Nuxt’s latest.json and nothing else', () => {
    expect(parseBuildId({ id: '6fd96ab7-802f', timestamp: 1 })).toBe('6fd96ab7-802f')
    expect(parseBuildId({ id: ' x ' })).toBe('x')
    for (const bad of [null, undefined, 'x', 3, {}, { id: '' }, { id: 7 }]) expect(parseBuildId(bad)).toBeNull()
  })

  it('counts any other deployed id as outdated, an unreadable answer or an unknown own id never', () => {
    expect(isOutdated('a', 'b')).toBe(true)
    expect(isOutdated('a', 'a')).toBe(false)
    expect(isOutdated('a', null)).toBe(false)
    expect(isOutdated('', 'b')).toBe(false)
  })

  it('finds latest.json under the build assets directory', () => {
    expect(latestBuildUrl('/', '/_nuxt/')).toBe('/_nuxt/builds/latest.json')
    expect(latestBuildUrl('/app/', '/_nuxt')).toBe('/app/_nuxt/builds/latest.json')
    expect(latestBuildUrl('', '')).toBe('/_nuxt/builds/latest.json')
  })
})

describe('when the app looks and when it may ask', () => {
  it('looks again on the foreground only after a minute', () => {
    expect(dueForForegroundCheck(1_000_000, null)).toBe(true)
    expect(dueForForegroundCheck(1_000_000, 1_000_000 - 30_000)).toBe(false)
    expect(dueForForegroundCheck(1_000_000, 1_000_000 - 60_000)).toBe(true)
  })
})

describe('whenInstalled', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('returns at once for a worker that is not installing', async () => {
    await expect(whenInstalled(worker('installed'))).resolves.toBeUndefined()
    await expect(whenInstalled(null)).resolves.toBeUndefined()
  })

  it('waits for the install to end, and gives up after the wait', async () => {
    const done = worker('installing')
    const spy = vi.fn()
    void whenInstalled(done, 1_000).then(spy)
    await vi.advanceTimersByTimeAsync(10)
    expect(spy).not.toHaveBeenCalled()
    done.move('installed')
    await vi.advanceTimersByTimeAsync(0)
    expect(spy).toHaveBeenCalled()

    const stuck = worker('installing')
    const gaveUp = vi.fn()
    void whenInstalled(stuck, 1_000).then(gaveUp)
    await vi.advanceTimersByTimeAsync(1_001)
    expect(gaveUp).toHaveBeenCalled()
  })
})

describe('checkForUpdate', () => {
  it('finds a worker that installs while it looks (and waits for it)', async () => {
    const reg = registration({ next: 'installing' })
    const found = await checkForUpdate({ registration: reg, fetchDeployedBuildId: deployed('same'), runningBuildId: 'same' })
    expect(found).toEqual({ waiting: true, outdated: false, failed: false })
    expect(reg.updates).toBe(1)
  })

  it('reports a worker that already waits', async () => {
    const found = await checkForUpdate({
      registration: registration({ waiting: true }),
      fetchDeployedBuildId: deployed('same'),
      runningBuildId: 'same',
    })
    expect(found.waiting).toBe(true)
  })

  it('has nothing to report when the worker and the build are current', async () => {
    const found = await checkForUpdate({ registration: registration(), fetchDeployedBuildId: deployed('same'), runningBuildId: 'same' })
    expect(found).toEqual({ waiting: false, outdated: false, failed: false })
  })

  it('catches a new build by its id alone, and asks the browser once more for the worker', async () => {
    const reg = registration()
    const found = await checkForUpdate({ registration: reg, fetchDeployedBuildId: deployed('new'), runningBuildId: 'old' })
    expect(found).toEqual({ waiting: false, outdated: true, failed: false })
    expect(reg.updates).toBe(2)
  })

  it('works without a registration (dev, no service worker): the id still says it', async () => {
    const found = await checkForUpdate({ registration: undefined, fetchDeployedBuildId: deployed('new'), runningBuildId: 'old' })
    expect(found).toEqual({ waiting: false, outdated: true, failed: false })
  })

  it('has learned nothing offline: failed, and neither signal set', async () => {
    const found = await checkForUpdate({
      registration: registration({ fails: true }),
      fetchDeployedBuildId: async () => {
        throw new Error('offline')
      },
      runningBuildId: 'old',
    })
    expect(found).toEqual({ waiting: false, outdated: false, failed: true })
  })

  it('is not failed when only one of the two answered', async () => {
    const found = await checkForUpdate({ registration: registration({ fails: true }), fetchDeployedBuildId: deployed('old'), runningBuildId: 'old' })
    expect(found.failed).toBe(false)
  })
})

describe('applyUpdate', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  const deps = (reg: RegistrationLike | undefined) => {
    const calls: string[] = []
    return {
      calls,
      registration: reg,
      activateWaiting: vi.fn(() => void calls.push('skipWaiting')),
      reload: vi.fn(() => void calls.push('reload')),
      check: vi.fn(async () => {
        calls.push('check')
        return { waiting: false, outdated: false, failed: false }
      }),
    }
  }

  it('looks first, lets the waiting worker take over, then reloads (after the fallback, if the worker does not reload first)', async () => {
    const d = deps(registration({ waiting: true }))
    const done = applyUpdate(d)
    await vi.advanceTimersByTimeAsync(10)
    expect(d.calls).toEqual(['check', 'skipWaiting'])
    await vi.advanceTimersByTimeAsync(4_000)
    await done
    expect(d.calls).toEqual(['check', 'skipWaiting', 'reload'])
  })

  it('looks once more when no worker waits, and activates the one it finds', async () => {
    const reg = registration()
    const d = deps(reg)
    d.check.mockImplementation(async () => {
      d.calls.push('check')
      reg.waiting = worker('installed')
      return { waiting: true, outdated: true, failed: false }
    })
    const done = applyUpdate(d)
    await vi.advanceTimersByTimeAsync(5_000)
    await done
    expect(d.calls).toEqual(['check', 'skipWaiting', 'reload'])
  })

  // The owner's fifty presses (2026-11-18, docs/plans/app-update.md): with `outdated` true and no waiting worker,
  // the press used to reload into the SAME old shell, so every press was a no-op and the sheet re-raised. This is
  // that state, encoded: pressing again and again activates nothing and reloads nothing, and it says so (`false`)
  // so Einstellungen can tell the truth instead of pretending. Restoring the old expectation (['check', 'reload'])
  // restores the bug.
  it('reloads nothing when no worker waits — fifty presses are fifty no-ops, and it says so', async () => {
    const d = deps(undefined)
    expect(await applyUpdate(d)).toBe(false)
    expect(d.calls).toEqual(['check'])
    expect(d.activateWaiting).not.toHaveBeenCalled()
    expect(d.reload).not.toHaveBeenCalled()
    // and again: nothing accumulates, nothing gets closer
    expect(await applyUpdate(d)).toBe(false)
    expect(d.calls).toEqual(['check', 'check'])
    expect(d.reload).not.toHaveBeenCalled()
  })

  it('reloads into the new build only once a worker is actually waiting', async () => {
    const d = deps(registration({ waiting: true }))
    const done = applyUpdate(d)
    await vi.advanceTimersByTimeAsync(5_000)
    expect(await done).toBe(true)
    expect(d.reload).toHaveBeenCalledTimes(1)
  })

  it('gives up on an install that never ends, bounded, and reloads nothing for it (nothing waits)', async () => {
    const reg = registration()
    reg.installing = worker('installing') // never finishes
    const d = deps(reg)
    d.check.mockImplementation(() => new Promise<never>(() => d.calls.push('check'))) // a look that never answers either
    const done = vi.fn()
    void applyUpdate(d).then(done)
    await vi.advanceTimersByTimeAsync(APPLY_INSTALL_WAIT_MS - 1)
    expect(done).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(10)
    expect(done).toHaveBeenCalled()
    expect(done.mock.calls[0]?.[0]).toBe(false)
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    expect(d.calls).toEqual(['check'])
    expect(d.reload).not.toHaveBeenCalled()
  })

  it('waits for a worker that is still installing when it does land, and then installs it', async () => {
    const installing = worker('installing')
    const reg = registration()
    reg.installing = installing
    const d = deps(reg)
    const done = applyUpdate(d)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(d.activateWaiting).not.toHaveBeenCalled() // an install under way is awaited, not skipped
    reg.waiting = installing
    reg.installing = null
    installing.move('installed')
    await vi.advanceTimersByTimeAsync(5_000)
    expect(await done).toBe(true)
    expect(d.calls).toEqual(['check', 'skipWaiting', 'reload'])
  })

  it('reloads even when the activation never answers (vite-pwa awaits its registration; WebKit leaves controllerchange out)', async () => {
    const d = deps(registration({ waiting: true }))
    d.activateWaiting = vi.fn(() => {
      d.calls.push('skipWaiting')
      return new Promise<void>(() => {}) // never settles
    }) as never
    const done = vi.fn()
    void applyUpdate(d).then(done, done)
    await vi.advanceTimersByTimeAsync(ACTIVATE_WAIT_MS + RELOAD_FALLBACK_MS - 1)
    expect(done).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(10)
    expect(d.calls).toEqual(['check', 'skipWaiting', 'reload'])
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    expect(d.calls).toEqual(['check', 'skipWaiting', 'reload'])
  })

  it('reloads when the activation throws — a rejection may never leave her with a dead row', async () => {
    const d = deps(registration({ waiting: true }))
    d.activateWaiting = vi.fn(() => {
      throw new Error('InvalidStateError: the worker is redundant')
    }) as never
    const done = applyUpdate(d)
    await vi.advanceTimersByTimeAsync(RELOAD_FALLBACK_MS + 10)
    expect(await done).toBe(true)
    expect(d.calls).toEqual(['check', 'reload'])
  })

  it('is no reload when the look itself rejects: there is still nothing to activate', async () => {
    const d = deps(undefined)
    d.check.mockRejectedValue(new Error('offline'))
    await expect(applyUpdate(d)).resolves.toBe(false)
    expect(d.check).toHaveBeenCalledTimes(1)
    expect(d.reload).not.toHaveBeenCalled()
  })

  it('gives up on a registration that never answers, without activating or reloading', async () => {
    const d = deps(undefined)
    d.registration = new Promise(() => {})
    const done = vi.fn()
    void applyUpdate(d).then(done)
    await vi.advanceTimersByTimeAsync(ACTIVATE_WAIT_MS - 1)
    expect(done).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(10)
    expect(done).toHaveBeenCalled()
    expect(done.mock.calls[0]?.[0]).toBe(false)
    expect(d.calls).toEqual(['check'])
    expect(d.activateWaiting).not.toHaveBeenCalled()
    expect(d.reload).not.toHaveBeenCalled()
  })
})

describe('reloadApp', () => {
  it('reloads, and navigates once more when the page is somehow still there (an iPhone app ignores a reload now and then)', () => {
    const location = { href: 'http://app.test/profil', reload: vi.fn(), replace: vi.fn() }
    const later = vi.fn()
    reloadApp(location, later)
    expect(location.reload).toHaveBeenCalledTimes(1)
    expect(location.replace).not.toHaveBeenCalled()
    expect(later).toHaveBeenCalledTimes(1)
    const [, ms] = later.mock.calls[0] as [() => void, number]
    expect(ms).toBe(RELOAD_RETRY_MS)
    ;(later.mock.calls[0] as [() => void])[0]()
    expect(location.replace).toHaveBeenCalledWith(location.href)
  })

  it('schedules the second navigation, so the shape of a working reload is a timer that never fires', () => {
    vi.useFakeTimers()
    const location = { href: 'http://app.test/', reload: vi.fn(), replace: vi.fn() }
    reloadApp(location)
    expect(vi.getTimerCount()).toBe(1)
    vi.advanceTimersByTime(RELOAD_RETRY_MS)
    expect(location.replace).toHaveBeenCalledWith('http://app.test/')
    vi.useRealTimers()
  })
})

describe('within', () => {
  it('takes the value, falls back on a rejection and on a promise that never settles', async () => {
    vi.useFakeTimers()
    const slow = new Promise<string>(() => {})
    const pending = within(slow, 'fallback', 1_000)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(await pending).toBe('fallback')
    expect(await within(Promise.reject(new Error('nope')), 'fallback', 1_000)).toBe('fallback')
    expect(await within(Promise.resolve('value'), 'fallback', 1_000)).toBe('value')
    vi.useRealTimers()
  })
})

describe('findRegistration', () => {
  it('takes the registration vite-pwa knows, else asks the browser (register() waits for an install under way), else none', async () => {
    const known = registration()
    const asked = registration()
    expect(await findRegistration(known, async () => asked)).toBe(known)
    expect(await findRegistration(undefined, async () => asked)).toBe(asked)
    expect(await findRegistration(null, undefined)).toBeUndefined()
    expect(
      await findRegistration(undefined, async () => {
        throw new Error('insecure context')
      }),
    ).toBeUndefined()
  })
})

describe('one tap reaches the build the server deploys, however far behind the device is', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  type Built = WorkerLike & { build: string; move(to: string): void }

  /**
   * A phone with the installed app, its registration as Chromium keeps it (reproduced with four real builds in
   * a real Chromium, 2026-10-14): the page runs `running`, a worker from an earlier look may still wait with the
   * build of that day, and the server deploys `deployed`. `update()` fetches the server's `sw.js`; a worker the
   * registration does not have yet installs for `installMs` (it downloads every changed file of the precache,
   * slow on a phone) and then waits, in place of the older waiting one. A reload is answered from the active
   * worker's precache: the page runs the build of the worker that took over, or the same build again.
   */
  function phone(opts: { running: string; waiting?: string; deployed: string; installMs: number }) {
    const at = (build: string, state: string): Built => Object.assign(worker(state), { build })
    const reg = {
      running: opts.running,
      waiting: (opts.waiting ? at(opts.waiting, 'installed') : null) as Built | null,
      installing: null as Built | null,
      async update() {
        if ((reg.installing ?? reg.waiting)?.build === opts.deployed || (!reg.installing && !reg.waiting && reg.running === opts.deployed)) return
        const next = at(opts.deployed, 'installing')
        reg.installing = next
        setTimeout(() => {
          reg.installing = null
          reg.waiting = next
          next.move('installed')
        }, opts.installMs)
      },
    }
    return reg
  }

  /** She taps „Jetzt aktualisieren“ every time a look raises the sheet; how often until it stays away. */
  async function tapsUntilCurrent(reg: ReturnType<typeof phone>, deployed: string) {
    const look = () => checkForUpdate({ registration: reg, fetchDeployedBuildId: async () => deployed, runningBuildId: reg.running })
    let taps = 0
    while (taps < 5) {
      const sheet = look().then((found) => found.waiting || found.outdated)
      await vi.advanceTimersByTimeAsync(20_000)
      if (!(await sheet)) break
      taps++
      let tookOver: string | null = null
      const done = applyUpdate({
        registration: reg,
        activateWaiting: () => {
          tookOver = reg.waiting?.build ?? null
          reg.waiting = null
        },
        reload: () => {
          if (tookOver) reg.running = tookOver
        },
        check: look,
      })
      await vi.advanceTimersByTimeAsync(5 * 60_000)
      await done
    }
    return taps
  }

  it('one build behind, its worker waiting: one tap', async () => {
    const reg = phone({ running: '1.20.0', waiting: '1.21.0', deployed: '1.21.0', installMs: 30_000 })
    expect(await tapsUntilCurrent(reg, '1.21.0')).toBe(1)
    expect(reg.running).toBe('1.21.0')
  })

  it('three builds behind, a worker from an earlier look still waiting with an older build: one tap, straight to the deployed build', async () => {
    const reg = phone({ running: '1.18.0', waiting: '1.19.1', deployed: '1.21.0', installMs: 30_000 })
    expect(await tapsUntilCurrent(reg, '1.21.0')).toBe(1)
    expect(reg.running).toBe('1.21.0')
  })

  it('three builds behind, the deployed build’s worker still downloading when she taps (longer than a look waits): one tap', async () => {
    const reg = phone({ running: '1.18.0', deployed: '1.21.0', installMs: 40_000 })
    expect(await tapsUntilCurrent(reg, '1.21.0')).toBe(1)
    expect(reg.running).toBe('1.21.0')
  })
})

describe('the service worker setup', () => {
  const config = read('../nuxt.config.ts')

  it('asks before an update takes over: prompt mode, no skipWaiting on install, and the first install claims the page', () => {
    expect(config).toMatch(/registerType:\s*'prompt'/)
    expect(config).toMatch(/skipWaiting:\s*false/)
    expect(config).toMatch(/clientsClaim:\s*true/)
  })

  it('keeps Web Push in the generated worker', () => {
    expect(config).toMatch(/importScripts:\s*\['\/push-sw\.js'\]/)
    const push = read('../public/push-sw.js')
    expect(push).toContain("addEventListener('push'")
    expect(push).toContain("addEventListener('notificationclick'")
  })

  it('leaves the hourly hard reload of Nuxt’s outdated-build check to the app’s own look', () => {
    expect(config).toMatch(/checkOutdatedBuildInterval:\s*false/)
  })
})

describe('the Cloudflare Pages headers (public/_headers)', () => {
  /** `{ '/sw.js': { 'Cache-Control': 'no-cache' } }` */
  const rules: Record<string, Record<string, string>> = {}
  let current = ''
  for (const raw of read('../public/_headers').split('\n')) {
    const line = raw.trimEnd()
    if (!line.trim() || line.trim().startsWith('#')) continue
    if (!/^\s/.test(line)) rules[(current = line.trim())] = {}
    else {
      const [name, ...value] = line.trim().split(':')
      rules[current]![name!.trim()] = value.join(':').trim()
    }
  }

  it('revalidates the worker, what it imports, the manifest and the shell every time', () => {
    for (const path of ['/sw.js', '/push-sw.js', '/manifest.webmanifest', '/', '/index.html', '/200.html']) {
      expect(rules[path]?.['Cache-Control'], path).toBe('no-cache')
    }
  })

  it('leaves /_nuxt/ to Nitro’s Cloudflare preset (it appends its own rules; Pages merges rules that match one URL)', () => {
    expect(Object.keys(rules).filter((path) => path.startsWith('/_nuxt') || path === '/*')).toEqual([])
  })
})

/**
 * The store around the rules (stores/appUpdate.ts): what a tap leaves behind for the next page, and that
 * it always ends in a navigation. A local stand-in for Nuxt (ref/computed on the global scope, a `$pwa`,
 * a `window` with the storages) — the same shape tests/support/nuxt.ts gives the other stores.
 */
describe('the update store', () => {
  const BUILD = 'build-1'
  const NEXT = 'build-2'

  /** A page start: `sessionStorage` as the browser kept it, `$pwa` as vite-pwa hands it over. */
  function launch(options: { pwa?: unknown; buildId?: string; session?: Record<string, string> } = {}) {
    vi.stubGlobal('ref', ref)
    vi.stubGlobal('computed', computed)
    vi.stubGlobal('useRuntimeConfig', () => ({ app: { buildId: options.buildId ?? BUILD, baseURL: '/', buildAssetsDir: '/_nuxt/' } }))
    vi.stubGlobal('useNuxtApp', () => ({ $pwa: options.pwa }))
    const session = new Map(Object.entries(options.session ?? {}))
    const storage = {
      getItem: (key: string) => session.get(key) ?? null,
      setItem: (key: string, value: string) => void session.set(key, String(value)),
      removeItem: (key: string) => void session.delete(key),
    }
    const location = { href: 'http://app.test/profil/einstellungen', reload: vi.fn(), replace: vi.fn() }
    vi.stubGlobal('window', { sessionStorage: storage, location })
    vi.stubGlobal('document', { addEventListener: () => undefined, visibilityState: 'visible' })
    vi.stubGlobal('navigator', { serviceWorker: undefined })
    setActivePinia(createPinia())
    return { store: useAppUpdateStore(), session, location }
  }

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('says the tap did not land when the page comes back on the build it was meant to leave', () => {
    const { store, session } = launch({ session: { 'bookretreats.update-attempt': BUILD } })
    expect(store.result).toBe('failed')
    expect(session.has('bookretreats.update-attempt')).toBe(false)
    expect(store.available).toBe(false)
  })

  it('says nothing when the reload came back on the new build (the update landed)', () => {
    const { store } = launch({ session: { 'bookretreats.update-attempt': NEXT } })
    expect(store.result).toBe('idle')
    expect(store.result).not.toBe('failed')
  })

  it('leaves the build it is leaving behind, and ends the tap in a navigation even when nothing answers', async () => {
    vi.useFakeTimers()
    const waiting = worker('installed')
    const registration = { waiting, installing: null, update: async () => undefined }
    const { store, session, location } = launch({
      session: {},
      pwa: {
        getSWRegistration: () => registration,
        updateServiceWorker: () => new Promise<void>(() => {}), // vite-pwa awaits its own registration
      },
    })
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')))
    const tapped = store.apply()
    // nothing is written before a page really leaves: a press that cannot install must leave no trace of a tap
    expect(session.get('bookretreats.update-attempt')).toBeUndefined()
    expect(store.applying).toBe(true)
    await vi.advanceTimersByTimeAsync(ACTIVATE_WAIT_MS + RELOAD_FALLBACK_MS + 10)
    expect(await tapped).toBe(true)
    expect(session.get('bookretreats.update-attempt')).toBe(BUILD)
    expect(location.reload).toHaveBeenCalledTimes(1)
    // and the second navigation stands ready, should the first not take (an iPhone app ignores one now and then)
    await vi.advanceTimersByTimeAsync(RELOAD_RETRY_MS)
    expect(location.replace).toHaveBeenCalledWith(location.href)
  })

  it('a press with no waiting worker touches nothing: no reload, no navigation, no marker for the next page', async () => {
    vi.useFakeTimers()
    const registration = { waiting: null, installing: null, update: async () => undefined }
    const { store, session, location } = launch({ session: {}, pwa: { getSWRegistration: () => registration } })
    vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => ({ id: BUILD }) }))
    const tapped = store.apply()
    await vi.advanceTimersByTimeAsync(APPLY_INSTALL_WAIT_MS + ACTIVATE_WAIT_MS + RELOAD_FALLBACK_MS + RELOAD_RETRY_MS + 10)
    expect(await tapped).toBe(false)
    expect(location.reload).not.toHaveBeenCalled()
    expect(location.replace).not.toHaveBeenCalled()
    expect(session.size).toBe(0)
    expect(store.applying).toBe(false)
  })
})
