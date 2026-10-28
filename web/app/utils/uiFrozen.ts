/**
 * „UI frozen“ watchdog (README „Sentry“): a timer that asks for a tick every second. While the main thread is
 * blocked the tick cannot run; when it runs again, a gap far above one second is how long the screen did not
 * react. Nothing else is measured, and nothing about her goes along (the plugin adds only the duration and the
 * route pattern).
 *
 * A gap does not count when the page was not in front: a background tab's timers are throttled and an iPhone
 * app is suspended, which looks the same from here. Any hidden moment since the last tick resets the clock.
 */

export const FROZEN_MS = 5_000
export const WATCH_TICK_MS = 1_000
/** Per page load, so one bad screen cannot flood the quota. */
export const MAX_REPORTS = 3

export interface FrozenWatchEnv {
  now: () => number
  /** Calls `fn` about every `ms`; returns the stop. */
  every: (fn: () => void, ms: number) => () => void
  /** Calls `fn` whenever the page goes to the back or comes to the front; returns the stop. */
  onVisibility: (fn: () => void) => () => void
  isVisible: () => boolean
}

/** Starts the watch; `report(ms)` fires for each freeze of at least `FROZEN_MS`. Returns the stop. */
export function watchFrozen(report: (blockedMs: number) => void, env: FrozenWatchEnv): () => void {
  let last = env.now()
  let reported = 0
  const reset = () => {
    last = env.now()
  }
  const stopVisibility = env.onVisibility(reset)
  const stopTimer = env.every(() => {
    const now = env.now()
    const gap = now - last
    last = now
    if (!env.isVisible() || gap - WATCH_TICK_MS < FROZEN_MS || reported >= MAX_REPORTS) return
    reported += 1
    report(Math.round(gap - WATCH_TICK_MS))
  }, WATCH_TICK_MS)
  return () => {
    stopTimer()
    stopVisibility()
  }
}
