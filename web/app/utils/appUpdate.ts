// Finding and applying a new release of the installed app (docs/parity.md, „App-Update“). Plain
// TypeScript with everything it touches handed in, so Vitest runs it in Node with a stand-in service
// worker registration; the store (stores/appUpdate.ts) and the plugin (plugins/app-update.client.ts)
// put the real browser behind it.
//
// Two independent signals say „there is a new version“:
//  1. a service worker that has installed and waits (`registration.waiting`) — what actually has the
//     new files, and what „Jetzt aktualisieren“ activates;
//  2. the build id the server deploys now (`/_nuxt/builds/latest.json`) differing from the one this page
//     was built with. A plain `fetch`, so it does not depend on service worker lifecycle events, which an
//     installed iPhone app resumes without (no navigation, no new check). It also tells the page when the
//     browser's own worker check has not run yet; a hit forces `registration.update()` anyway.

/** While the app stays open: how often it looks again. */
export const CHECK_INTERVAL_MS = 30 * 60_000
/** Coming back to the foreground looks again at most this often (a quick app switch is not a visit). */
export const FOREGROUND_GAP_MS = 60_000
/** How long a check waits for a worker that is installing to finish. */
export const INSTALL_WAIT_MS = 15_000
/**
 * After she tapped „Jetzt aktualisieren“: how long the look and the install of the deployed build's worker may
 * take together (a release changes dozens of files, which a phone on a slow link downloads one after the
 * other). The button shows that it is busy meanwhile; after it, whatever waits takes over.
 */
export const APPLY_INSTALL_WAIT_MS = 60_000
/** `updateServiceWorker(true)` reloads by itself once the worker took over; if that never comes, so do we. */
export const RELOAD_FALLBACK_MS = 4_000

/**
 * How long the waiting worker is given to take over after `updateServiceWorker(true)` (`SKIP_WAITING` →
 * it activates, claims the page and vite-pwa reloads on `controllerchange`). Posting the message itself
 * returns at once — vite-pwa awaits its own registration first, and on iOS the activation can be left
 * hanging — so the tap may not wait for that promise: normally the reload comes in under a second, and
 * `RELOAD_FALLBACK_MS` after it, at the latest, so do we.
 */
export const ACTIVATE_WAIT_MS = 5_000
/** A `location.reload()` that did not take (an iPhone home-screen app ignores one now and then) is followed by this. */
export const RELOAD_RETRY_MS = 1_500

export interface WorkerLike {
  state: string
  addEventListener(type: 'statechange', listener: () => void): void
  removeEventListener(type: 'statechange', listener: () => void): void
}

/** What of a `ServiceWorkerRegistration` the logic needs. */
export interface RegistrationLike {
  update(): Promise<unknown>
  readonly waiting: WorkerLike | null
  readonly installing: WorkerLike | null
}

/**
 * The page's registration. vite-pwa learns it from `navigator.serviceWorker.register()`, which the browser
 * answers only once an install already under way has ended (a registration runs its jobs one at a time): a
 * page that starts while the new worker downloads a release does not know it for that long, so a look cannot
 * wait for that worker and „Jetzt aktualisieren“ cannot let it take over (it reloaded into the same build).
 * `navigator.serviceWorker.getRegistration()` (`lookup`) answers at once.
 */
export async function findRegistration(
  known: RegistrationLike | null | undefined,
  lookup: (() => Promise<RegistrationLike | null | undefined>) | undefined,
): Promise<RegistrationLike | undefined> {
  if (known) return known
  try {
    return (await lookup?.()) ?? undefined
  } catch {
    return undefined
  }
}

/** The build id inside `latest.json` (`{ id, timestamp }`), null for anything else. */
export function parseBuildId(json: unknown): string | null {
  if (!json || typeof json !== 'object') return null
  const id = (json as { id?: unknown }).id
  return typeof id === 'string' && id.trim() ? id.trim() : null
}

/**
 * The deployed build is not the one running. Build ids are random (no order), so any difference counts;
 * an unreadable answer (offline, no file: null) never does, and neither does a page that does not know
 * its own id.
 */
export function isOutdated(running: string, deployed: string | null): boolean {
  return Boolean(running) && deployed !== null && deployed !== running
}

/** Where the build id is served: `<buildAssetsDir>builds/latest.json` (`/_nuxt/builds/latest.json`). */
export function latestBuildUrl(baseURL: string, buildAssetsDir: string): string {
  const join = (a: string, b: string) => `${a.replace(/\/+$/, '')}/${b.replace(/^\/+/, '')}`
  return join(join(baseURL || '/', buildAssetsDir || '/_nuxt/'), 'builds/latest.json')
}

/** A look because the app came back to the foreground: not if one was made a moment ago. */
export function dueForForegroundCheck(now: number, lastCheckAt: number | null, gapMs = FOREGROUND_GAP_MS): boolean {
  return lastCheckAt === null || now - lastCheckAt >= gapMs
}

const NON_TEXT_INPUTS = new Set(['button', 'checkbox', 'radio', 'range', 'color', 'file', 'image', 'reset', 'submit'])

/** A text field has the cursor (the keyboard is, or is about to be, up): nothing may take the screen then. */
export function isTyping(active: Element | null): boolean {
  if (!active) return false
  const tag = active.tagName?.toLowerCase()
  if (tag === 'textarea') return true
  if (tag === 'input') return !NON_TEXT_INPUTS.has((active as HTMLInputElement).type?.toLowerCase() ?? 'text')
  return (active as HTMLElement).isContentEditable === true
}

/** The sheet may rise: nobody is typing and no other dialog or sheet is open. */
export function canInterrupt(now: { typing: boolean; dialogOpen: boolean }): boolean {
  return !now.typing && !now.dialogOpen
}

export interface UpdateCheck {
  /** A new worker has installed and waits for her go. */
  waiting: boolean
  /** The server deploys another build than the one running. */
  outdated: boolean
  /** Nothing could be learned (offline, no worker and no `latest.json`). */
  failed: boolean
}

export interface CheckDeps {
  /** The page's registration; none in dev, in a browser without service workers, or before it registered. */
  registration: RegistrationLike | null | undefined
  /** The build id the server deploys now; null when it cannot be read. */
  fetchDeployedBuildId: () => Promise<string | null>
  /** The id this page was built with. */
  runningBuildId: string
  installWaitMs?: number
}

/** Resolves when `worker` has finished installing (or failed, or the wait is over). */
export function whenInstalled(worker: WorkerLike | null, waitMs = INSTALL_WAIT_MS): Promise<void> {
  if (!worker || worker.state !== 'installing') return Promise.resolve()
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer)
      worker.removeEventListener('statechange', onChange)
      resolve()
    }
    const onChange = () => {
      if (worker.state !== 'installing') done()
    }
    const timer = setTimeout(done, waitMs)
    worker.addEventListener('statechange', onChange)
  })
}

/**
 * Looks now: asks the browser for a newer worker (`registration.update()`, which fetches `sw.js` past
 * every cache), reads the deployed build id, and reports what it found. A worker that installs during the
 * wait is counted, so the caller can answer „du hast die neueste Version“ with confidence.
 */
export async function checkForUpdate(deps: CheckDeps): Promise<UpdateCheck> {
  const { registration } = deps
  const swLook = (async () => {
    if (!registration) return false
    try {
      await registration.update()
      await whenInstalled(registration.installing, deps.installWaitMs)
      return true
    } catch {
      return false
    }
  })()
  const deployed = await deps.fetchDeployedBuildId().catch(() => null)
  const swAnswered = await swLook
  const outdated = isOutdated(deps.runningBuildId, deployed)
  // A deployed build the page does not run, with no worker installed for it yet: ask again, it is
  // probably on its way (the file and `latest.json` change together, but the browser may have checked
  // `sw.js` a moment before the deploy finished).
  if (outdated && registration && !registration.waiting && !registration.installing) {
    try {
      await registration.update()
      await whenInstalled(registration.installing, deps.installWaitMs)
    } catch {
      // the id alone already says it
    }
  }
  return {
    waiting: Boolean(registration?.waiting),
    outdated,
    failed: deployed === null && !swAnswered,
  }
}

export interface ApplyDeps {
  /** The page's registration — a value, or the promise of one (`getRegistration()`); awaited, but never for ever. */
  registration: Promise<RegistrationLike | null | undefined> | RegistrationLike | null | undefined
  /** vite-pwa's `updateServiceWorker(true)`: posts SKIP_WAITING and reloads once the worker is in control. */
  activateWaiting: () => Promise<void> | void
  reload: () => void
  check: () => Promise<UpdateCheck>
  reloadFallbackMs?: number
  installWaitMs?: number
}

/**
 * „Jetzt aktualisieren“ and „Neu laden“: make sure the worker of the build the server deploys *now* waits,
 * let it take over and reload. Nothing is unregistered or cleared, so the push subscription (it belongs
 * to the registration) and her session stay. Without a worker to activate (dev; a deploy the browser has
 * not picked up) it still reloads.
 *
 * Always looks first, even with a worker waiting: that worker may be one the browser installed days ago
 * (an earlier look, the update check after a push) and hold a build that is no longer the newest. Taking it
 * over brings her one release forward and the sheet back. The look fetches the server's `sw.js`, and a newer
 * worker that installs replaces the old one in `waiting`. A worker still installing after the look (a phone
 * downloads a release file by file) is awaited instead of reloading into the build the page already runs:
 * with no worker taking over, the reload is answered from the active worker's precache. The look and the
 * install together get `installWaitMs` at most; then whatever waits takes over, and the page reloads once.
 * Nothing here repeats by itself.
 *
 * Whatever happens, this ends in `reload()` — that is the whole point of the tap (owner, 2026-10-14: an
 * iPhone tap „did nothing, nothing visible“). Every step is capped (`applyUpdate` returns in `installWaitMs`
 * + `ACTIVATE_WAIT_MS` + `reloadFallbackMs` at the very most, so `applying` cannot stay true and no button
 * stays dead) and every failure is swallowed: a look, an activation and vite-pwa's own reload each may
 * reject, hang, or never come at all (WebKit leaves `controllerchange` out, and its `update()` answers only
 * after an install under way). A tap that cannot bring a new worker still reloads — into the build the
 * active worker serves — and says so in Einstellungen (stores/appUpdate.ts, `result: 'failed'`).
 */
export async function applyUpdate(deps: ApplyDeps): Promise<void> {
  const waitMs = deps.installWaitMs ?? APPLY_INSTALL_WAIT_MS
  const started = Date.now()
  const left = () => Math.max(0, waitMs - (Date.now() - started))
  // Every step is bounded and every failure is swallowed: whatever the browser does with the worker,
  // her tap ends in a reload (the harness: WebKit's `update()` answers only after an install under way,
  // vite-pwa's `updateServiceWorker` awaits its own registration, and on an iPhone the reload on
  // `controllerchange` never comes — without this, a tap that hangs on any of those does nothing at all
  // and leaves the button busy for ever).
  try {
    await within(Promise.resolve(deps.check()), undefined, left())
    // The registration may be a promise (`getRegistration` answers at once, but not in every browser).
    const registration = await within(Promise.resolve(deps.registration), undefined, Math.min(ACTIVATE_WAIT_MS, left()))
    await whenInstalled(registration?.installing ?? null, left())
    if (registration?.waiting) {
      await within(Promise.resolve(deps.activateWaiting()), undefined, Math.min(ACTIVATE_WAIT_MS, left()))
      // vite-pwa reloads on `controllerchange`; when that does not come (WebKit), the reload below does.
      await sleep(Math.min(deps.reloadFallbackMs ?? RELOAD_FALLBACK_MS, left()))
    }
  } catch {
    // Nothing may keep the button busy: the reload is the answer.
  }
  deps.reload()
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * `work` gets `ms` at most, and neither a rejection nor a promise that never settles may hold the caller:
 * the tap's own reload is what closes the sheet, so it may not depend on a step that never answers.
 */
export async function within<T>(work: Promise<T>, fallback: T, ms: number): Promise<T> {
  const done = work.catch(() => fallback)
  return Promise.race([done, sleep(ms).then(() => fallback)])
}

/**
 * The reload that ends the tap and the only way the sheet goes away. An installed iPhone app ignores a
 * `reload()` now and then (WebKit, standalone); a page that is still there a moment later navigates once
 * more, so the tap always ends in a navigation. Never more than once: the second try is a page load like
 * any other, and the code that asked for it is gone with the first.
 */
export function reloadApp(
  location: Pick<Location, 'reload' | 'replace' | 'href'>,
  later: (fn: () => void, ms: number) => unknown = (fn, ms) => setTimeout(fn, ms),
): void {
  location.reload()
  later(() => location.replace(location.href), RELOAD_RETRY_MS)
}
