import { defineStore } from 'pinia'
import {
  applyUpdate,
  checkForUpdate,
  dueForForegroundCheck,
  findRegistration,
  latestBuildUrl,
  parseBuildId,
  reloadApp,
  type CheckDeps,
  type RegistrationLike,
  type UpdateCheck,
} from '~/utils/appUpdate'

/** What the last look found; `idle` before any. */
export type UpdateResult = 'idle' | 'checking' | 'current' | 'available' | 'failed'

/**
 * The build id a tap sent the app away from, kept across the reload (`sessionStorage`). Comes back: the page
 * still runs it, so the update did not happen — nothing to activate, or a release that did not arrive — and
 * Einstellungen says so instead of showing the same quiet „Es gibt eine neue Version“.
 */
const ATTEMPT_KEY = 'bookretreats.update-attempt'

/**
 * A new release of the installed app (utils/appUpdate.ts has the logic, docs/parity.md „App-Update“ the
 * rules). **There is no sheet any more** (owner decision, 2026-11-18, docs/plans/app-update.md): with
 * `skipWaiting` off nothing can be forced while a page runs, so an update installs itself in the background
 * and the member meets it on the next start, through „Was ist neu“ — about the version actually running.
 * What is left here is what the app knows and the one place a member can ask on purpose, Einstellungen → App.
 *
 * `waiting` and `outdated` are deliberately different, because only one of them can be acted on: a `waiting`
 * worker is an update one press installs; an `outdated` build with no worker is an update on its way, which
 * the browser fetches by itself and the next start runs. The row in Einstellungen says which.
 */
export const useAppUpdateStore = defineStore('appUpdate', () => {
  /** A new service worker has installed and waits. */
  const waiting = ref(false)
  /** The server deploys another build than this page runs. */
  const outdated = ref(false)
  const checking = ref(false)
  const applying = ref(false)
  const result = ref<UpdateResult>('idle')

  /** Either kind of news: what the Einstellungen row reports. Never something that takes the screen. */
  const available = computed(() => waiting.value || outdated.value)
  /** An update one press will install now (`skipWaiting` off: only a waiting worker can be activated). */
  const installable = computed(() => waiting.value)

  let lastCheckAt: number | null = null
  let inflight: Promise<UpdateCheck> | null = null

  /** The page's registration, also while vite-pwa's `register()` still waits for an install (`findRegistration`). */
  function registration(): Promise<RegistrationLike | undefined> {
    if (!import.meta.client) return Promise.resolve(undefined)
    const known = useNuxtApp().$pwa?.getSWRegistration?.() as RegistrationLike | undefined
    const browser = typeof navigator === 'undefined' ? undefined : navigator.serviceWorker
    return findRegistration(known, browser ? () => browser.getRegistration() : undefined)
  }

  /** The build id the server deploys now: a plain request past every cache, so no worker event is needed. */
  async function fetchDeployedBuildId(): Promise<string | null> {
    const { baseURL, buildAssetsDir } = useRuntimeConfig().app
    try {
      const response = await fetch(`${latestBuildUrl(baseURL, buildAssetsDir)}?t=${Date.now()}`, { cache: 'no-store' })
      return response.ok ? parseBuildId(await response.json()) : null
    } catch {
      return null
    }
  }

  /** The id this page was built with (`version.txt`'s release carries it no further than the build). */
  function runningBuildId(): string {
    return String(useRuntimeConfig().app.buildId ?? '')
  }

  async function deps(): Promise<CheckDeps> {
    return { registration: await registration(), fetchDeployedBuildId, runningBuildId: runningBuildId() }
  }

  /**
   * A tap that did not land (the page came back on the very build it tried to leave) is the one case the
   * app used to swallow whole: the reload happened, the build did not change, and nothing said so. Read
   * once per page, and only for the build it was meant to leave.
   */
  function readFailedAttempt(): boolean {
    if (!import.meta.client) return false
    try {
      const attempted = window.sessionStorage.getItem(ATTEMPT_KEY)
      window.sessionStorage.removeItem(ATTEMPT_KEY)
      return attempted !== null && attempted === runningBuildId()
    } catch {
      return false
    }
  }

  // The page after a tap: it came back on the build that tap was meant to leave, so nothing came of it.
  if (readFailedAttempt()) result.value = 'failed'

  function run(): Promise<UpdateCheck> {
    inflight ??= deps()
      .then(checkForUpdate)
      .finally(() => {
        inflight = null
      })
    return inflight
  }

  /** The browser told us a worker is waiting (`$pwa.needRefresh`). */
  function markWaiting() {
    waiting.value = true
    if (result.value !== 'checking') result.value = 'available'
  }

  /**
   * Looks now. `manual` (Einstellungen' button) always looks and shows the answer; `foreground` (the app
   * came back) skips a look made a moment ago. Never throws: a look that learns nothing is `failed`.
   */
  async function check({ manual = false, foreground = false } = {}): Promise<UpdateResult> {
    if (!import.meta.client) return result.value
    if (foreground && !dueForForegroundCheck(Date.now(), lastCheckAt)) return result.value
    lastCheckAt = Date.now()
    checking.value = true
    if (manual) result.value = 'checking'
    try {
      const found = await run()
      waiting.value = found.waiting || waiting.value
      outdated.value = found.outdated
      if (available.value) result.value = 'available'
      else if (!found.failed) result.value = 'current'
      else if (manual) result.value = 'failed'
      else if (result.value === 'checking') result.value = 'idle'
      return result.value
    } finally {
      checking.value = false
    }
  }

  /**
   * The one press in Einstellungen: install a waiting worker and reload into it. With none waiting it does
   * nothing and returns `false` — the build is on its way and the next start runs it; reloading the same old
   * shell is the dead end the owner reported (fifty presses, 2026-11-18). Every step inside is bounded
   * (utils/appUpdate.ts), so `applying` cannot stay true.
   *
   * The build she was on goes into `sessionStorage` in the reload itself, so it is only written when a page is
   * really leaving: a page that comes back on the build it was meant to leave says the tap did not land
   * (`result: 'failed'`) instead of the same quiet „Es gibt eine neue Version“.
   */
  async function apply(): Promise<boolean> {
    if (applying.value) return false
    applying.value = true
    try {
      return await applyUpdate({
        registration: registration(),
        activateWaiting: () => useNuxtApp().$pwa?.updateServiceWorker(true),
        reload: () => {
          noteAttempt()
          reloadApp(window.location)
        },
        check: run,
      })
    } finally {
      // The reload normally ends this page first; if it did not, she can try again.
      applying.value = false
    }
  }

  /** Remembers which build this tap is meant to leave (read again by `readFailedAttempt` on the next page). */
  function noteAttempt() {
    if (!import.meta.client) return
    try {
      window.sessionStorage.setItem(ATTEMPT_KEY, runningBuildId())
    } catch {
      // a browser without sessionStorage (private mode): the honest line is a nicety, the update is not
    }
  }

  return { waiting, outdated, checking, applying, result, available, installable, markWaiting, check, apply }
})
