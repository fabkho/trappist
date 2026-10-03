import type { KeyValueStorage } from './saveQueue'

/**
 * Which tab owns which send queue (the chat's: a message written offline is
 * kept in localStorage and goes out when the connection is back, even after a
 * reload or a killed PWA).
 *
 * The problem: every tab of one member used to read and write the same
 * localStorage key. Each tab keeps its line in memory and writes the *whole*
 * line on every change, so two tabs overwrote each other and a message queued
 * offline in one could vanish with the next write of the other.
 *
 * The design: **one key per tab**, `<prefix>.<tab id>`. A tab only ever writes
 * its own key, so nothing is overwritten. What a tab queued must still outlive
 * the tab (a reload, a closed tab, an iOS app kill), so a key is not tied to
 * the tab's lifetime but to a **Web Lock** with the key's name, held for as
 * long as the page lives (`navigator.locks`, released by the browser when the
 * page goes, however it goes):
 *
 * - **Claim.** The tab id is kept in `sessionStorage`, which survives a reload
 *   of the tab, so a reloaded tab asks for its own old key and finds its line
 *   again. If the lock is not free (a duplicated tab copies `sessionStorage`,
 *   or the old page is still unloading) it takes a fresh id instead.
 * - **Orphans.** A key nobody holds the lock of belongs to a page that is
 *   gone: its owner was closed or killed with messages still waiting. Any tab
 *   of the same member can take it over: it requests the key's lock with
 *   `ifAvailable` (so only one tab wins, and a live owner is never touched),
 *   hands the stored line to its own queue (`adopt`), deletes the key, and lets
 *   the lock go. The queue's own key is written (inside `adopt`) before the
 *   orphan's is removed, so a crash in between sends a message twice at worst;
 *   every message carries a client id, and the server stores one row per client
 *   id, so twice is harmless.
 * - **The old single key** (`<prefix>` itself, from before this change) is
 *   nobody's, so it is adopted the same way.
 * - **No Web Locks** (an old browser, a page that is not a secure context):
 *   `claimQueue` is not used and the caller falls back to the single shared
 *   key, as before. Nothing is lost that was not lost before.
 *
 * Framework-free: the lock manager, the storage and the id source are passed
 * in, so `tests/queue-ownership.test.ts` drives it with fakes.
 */

/** The part of `navigator.locks` this needs. */
export type LockManagerLike = {
  request(
    name: string,
    options: { mode?: 'exclusive' | 'shared'; ifAvailable?: boolean },
    callback: (lock: unknown) => unknown,
  ): Promise<unknown>
}

/** `localStorage`, with the ability to list its keys. */
export type ScanStorage = KeyValueStorage & {
  readonly length: number
  key(index: number): string | null
}

export type ClaimOptions = {
  storage: ScanStorage
  locks: LockManagerLike
  /** Per tab, survives its reloads: `sessionStorage`. Without it every page load is a new tab. */
  tabStorage?: KeyValueStorage | null
  /** `trappist.chatQueue.<member id>`; the tab's key is `<prefix>.<tab id>`. */
  prefix: string
  newId?: () => string
}

export type TabQueue = {
  /** The localStorage key this tab (and only this tab) writes its line to. */
  key: string
  /**
   * Takes over the line of every queue of this member whose page is gone.
   * `adopt` gets the stored text; it must have made it its own (persisted)
   * before it returns, as the orphan's key is removed right after.
   * Resolves to how many queues were taken over.
   */
  adoptOrphans(adopt: (raw: string, orphanKey: string) => void | Promise<void>): Promise<number>
  /** Lets the lock go (signing out); the key, if it holds a line, becomes an orphan. */
  release(): void
}

export const TAB_ID_STORAGE_KEY = 'trappist.tabId'

const randomId = () =>
  `${Date.now().toString(36)}${Math.floor(Math.random() * 36 ** 6).toString(36)}`

/**
 * Tries to take the lock called `name` without waiting. Resolves to the
 * function that gives it back, or null if somebody else holds it. The lock is
 * held by a callback that does not return until `release()` is called.
 */
export function tryHold(locks: LockManagerLike, name: string): Promise<(() => void) | null> {
  return new Promise((resolve) => {
    locks
      .request(name, { mode: 'exclusive', ifAvailable: true }, (lock) => {
        if (!lock) {
          resolve(null)
          return undefined
        }
        return new Promise<void>((release) => resolve(() => release()))
      })
      .catch(() => resolve(null))
  })
}

/** Gives this tab a key of its own and the lock that says "this page is alive". */
export async function claimQueue(options: ClaimOptions): Promise<TabQueue> {
  const { storage, locks, prefix } = options
  const newId = options.newId ?? randomId

  let key = ''
  let release: (() => void) | null = null
  const remembered = options.tabStorage?.getItem(TAB_ID_STORAGE_KEY) ?? null
  for (let attempt = 0; attempt < 5 && !release; attempt++) {
    const id = attempt === 0 && remembered ? remembered : newId()
    key = `${prefix}.${id}`
    release = await tryHold(locks, key)
    if (release) options.tabStorage?.setItem(TAB_ID_STORAGE_KEY, id)
  }
  if (!release) throw new Error('No send queue of its own could be claimed')
  let held: (() => void) | null = release

  let sweeping: Promise<number> | null = null

  function orphanCandidates(): string[] {
    const found: string[] = []
    for (let index = 0; index < storage.length; index++) {
      const other = storage.key(index)
      if (other === null || other === key) continue
      if (other === prefix || other.startsWith(`${prefix}.`)) found.push(other)
    }
    return found
  }

  async function sweep(adopt: (raw: string, orphanKey: string) => void | Promise<void>) {
    let taken = 0
    for (const orphan of orphanCandidates()) {
      const giveBack = await tryHold(locks, orphan)
      if (!giveBack) continue // its page is alive, or another tab is taking it over right now
      try {
        const raw = storage.getItem(orphan)
        if (raw !== null) {
          await adopt(raw, orphan)
          storage.removeItem(orphan)
          taken++
        }
      } finally {
        giveBack()
      }
    }
    return taken
  }

  return {
    key,
    adoptOrphans(adopt) {
      // One sweep at a time per tab; a second call joins the one under way.
      sweeping ??= sweep(adopt).finally(() => (sweeping = null))
      return sweeping
    },
    release() {
      held?.()
      held = null
    },
  }
}
