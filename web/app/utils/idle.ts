/**
 * Runs `task` once the browser has nothing better to do, so work nobody waits on
 * (reading Friends before she taps the tab) never slows the screen she looks at.
 * `requestIdleCallback` where there is one; Safari has none, so a timer after the
 * page settled stands in. `timeout` is the latest it may wait. Returns the cancel.
 */
export function afterIdle(task: () => void, { timeout = 2_000, fallback = 500 } = {}): () => void {
  if (typeof window === 'undefined') return () => undefined
  if (typeof window.requestIdleCallback === 'function') {
    const handle = window.requestIdleCallback(task, { timeout })
    return () => window.cancelIdleCallback?.(handle)
  }
  const handle = setTimeout(task, fallback)
  return () => clearTimeout(handle)
}
