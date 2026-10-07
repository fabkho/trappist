/**
 * The push to a screen and back (docs/MOTION.md, Push), after Libellus' push to
 * the Profile (its plugins/profile-transition.client.ts): a screen pushed from
 * another fades in as the one left fades out (one's opacity the other's
 * complement) and rises `md` into place over `standard`; Back plays it the
 * other way over `exit`, the screen sinking `md` as it fades. The tab bar does
 * not move. Built on the View Transitions API: two fixed states and a
 * crossfade need nothing more, and a second tap mid-way simply completes it.
 * Which way a change goes is `pushDirection` (utils/push.ts): down a path is a
 * push, up it a back, everything else (a tab, a query, the way in) changes at once.
 *
 * - The old state is captured before the router swaps the page (`beforeResolve`
 *   waits for it); the new one once the new page is drawn (`page:finish`) and
 *   put at the place the router will scroll it to: the top for a push, the place
 *   it was left for a back.
 * - No transition with Reduce Motion, in a browser without the API (it just
 *   navigates), or on a Back the browser has animated itself (iOS Safari's edge
 *   swipe: `hasUAVisualTransition`).
 * - The names and keyframes are in main.css (`data-push-transition`) and the
 *   UI layer's ui.css (`page-fade-in`, `page-rise`, …).
 */

/** The longest the new state may keep the page frozen (a slow first load of a page's code): a safety net, not a wait. */
const LIMIT_MS = 500

/** One push under way: which navigation it belongs to, and how it takes its new picture. */
type Run = { id: number; to: string; finish: () => void }

export default defineNuxtPlugin((nuxtApp) => {
  if (typeof document.startViewTransition !== 'function') return
  const router = useRouter()
  const root = document.documentElement

  let browserAnimated = false
  window.addEventListener(
    'popstate',
    (event) => (browserAnimated = Boolean((event as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition)),
    { capture: true },
  )

  /**
   * The push under way (null: none waits). A second tap starts a run of its own;
   * everything that belongs to the first (its end, a failure of its navigation)
   * is told apart by the run, so it never touches the second.
   */
  let current: Run | null = null
  let runs = 0
  /** Where the new page is put before its picture is taken. */
  let place: { left: number; top: number } = { left: 0, top: 0 }

  // After Nuxt's own `beforeResolve` that lets the browser paint the tap first
  // (registered when the app is ready): a transition pauses painting until its
  // new state is in, so started earlier, that guard would wait out its fallback.
  onNuxtReady(() =>
    router.beforeResolve((to, from) => {
      const animatedByBrowser = browserAnimated
      browserAnimated = false
      const direction = pushDirection(pushPath(to.path, to.meta.pushParent), pushPath(from.path, from.meta.pushParent))
      if (!direction || prefersReducedMotion() || animatedByBrowser) return
      // A push still waiting for its picture takes what is there now: this one takes over.
      current?.finish()
      const id = ++runs
      root.dataset.pushTransition = direction
      let captured!: () => void
      const oldCaptured = new Promise<void>((resolve) => (captured = resolve))
      const drawn = new Promise<void>((resolve) => {
        const limit = setTimeout(() => run.finish(), LIMIT_MS)
        const run: Run = {
          id,
          to: to.fullPath,
          finish: () => {
            clearTimeout(limit)
            if (current?.id === id) current = null
            resolve()
          },
        }
        current = run
      })
      const transition = document.startViewTransition(() => {
        captured()
        return drawn
      })
      const done = () => {
        // Only the latest push takes the attribute away: a newer one is still using it.
        if (id === runs) delete root.dataset.pushTransition
      }
      // Skipped (another took over) is not an error here: the page has changed all the same.
      transition.ready.catch(() => {})
      void transition.finished.then(done, done)
      // The page swaps only once the old state is on its picture.
      return oldCaptured
    }),
  )

  router.afterEach((to, _from, failure) => {
    const run = current
    // Not this push's navigation (one a newer tap cancelled): nothing to do with it.
    if (!run || run.to !== to.fullPath) return
    if (failure) return run.finish()
    // Where the router will scroll: the top for a push; for a back, the place it saved in the history entry.
    const saved = (window.history.state as { scroll?: { left: number; top: number } | null } | null)?.scroll ?? null
    place = root.dataset.pushTransition === 'back' && saved ? saved : { left: 0, top: 0 }
  })

  // The new page is drawn: put it where the router is about to scroll it (a no-op for the router then) and take its picture.
  nuxtApp.hook('page:finish', () => {
    if (!current) return
    window.scrollTo(place.left, place.top)
    current.finish()
  })
})
