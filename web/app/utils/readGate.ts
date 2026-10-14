/**
 * One read for many callers (r10: the app's own request volume saturated the database). Several places ask for the
 * same thing at nearly the same moment — the tab bar coming back after a chat, the live channel's resync and the
 * page's own return to the foreground — and some reads are expensive enough that a few minutes old is fine.
 *
 * `run(key, read)`:
 * - a read of `key` already on its way is the one the caller gets (never two at once);
 * - one that finished less than `freshMs` ago is enough: nothing is read, it resolves at once;
 * - otherwise `read` runs. It resolves `false` when it did not get an answer worth keeping (an error, a stale
 *   answer): then the next call reads again.
 *
 * `force` skips the freshness, never the read on its way (one that started a moment ago is as good). `forget(key)`
 * makes the next call read (something changed); `forget()` forgets everything (another member on this device).
 */
export type ReadGate = {
  run: (key: string, read: () => Promise<boolean | void>, options?: { force?: boolean }) => Promise<void>
  forget: (key?: string) => void
  /** Whether `key` was read less than `freshMs` ago. */
  fresh: (key: string) => boolean
}

export function createReadGate(freshMs: number, now: () => number = Date.now): ReadGate {
  const running = new Map<string, Promise<void>>()
  const readAt = new Map<string, number>()
  /** Bumped by `forget`: a read that started before it is too old to count as fresh. */
  const version = new Map<string, number>()
  let epoch = 0

  const fresh = (key: string) => {
    const at = readAt.get(key)
    return at !== undefined && now() - at < freshMs
  }

  function run(key: string, read: () => Promise<boolean | void>, { force = false }: { force?: boolean } = {}) {
    const onItsWay = running.get(key)
    if (onItsWay) return onItsWay
    if (!force && fresh(key)) return Promise.resolve()
    const mine = { epoch, version: version.get(key) ?? 0 }
    // Held in an object: a read that throws before its first await reaches `finally` before `reading` exists.
    const slot: { reading?: Promise<void>; settled: boolean } = { settled: false }
    const reading: Promise<void> = (async () => {
      try {
        const kept = await read()
        if (kept !== false && mine.epoch === epoch && mine.version === (version.get(key) ?? 0)) readAt.set(key, now())
      } finally {
        slot.settled = true
        if (slot.reading && running.get(key) === slot.reading) running.delete(key)
      }
    })()
    slot.reading = reading
    if (!slot.settled) running.set(key, reading)
    return reading
  }

  function forget(key?: string) {
    if (key === undefined) {
      epoch++
      readAt.clear()
      running.clear()
      return
    }
    readAt.delete(key)
    version.set(key, (version.get(key) ?? 0) + 1)
  }

  return { run, forget, fresh }
}
