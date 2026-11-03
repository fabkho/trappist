import { describe, expect, it } from 'vitest'
import { claimQueue, TAB_ID_STORAGE_KEY, type LockManagerLike, type ScanStorage } from '#layers/chat/app/utils/queue'

/**
 * The paths the app kept for the chat layer's queue (`@/data/saveQueue`, `@/data/queueOwnership`) and the key it keeps
 * its tab id under (`trappist.tabId`). The queue's own rules (whose queue is whose, takeover, adoption) are tested in
 * `@fabkho/chat`; these three are the app's wiring. The lock manager and the storages are fakes.
 */

/** `navigator.locks`, enough of it: exclusive locks that `ifAvailable` asks for. */
function fakeLocks(): LockManagerLike & { held: Set<string> } {
  const held = new Set<string>()
  return {
    held,
    async request(name, options, callback) {
      if (held.has(name)) {
        if (options.ifAvailable) return await callback(null)
        throw new Error('waiting for a lock is not needed here')
      }
      held.add(name)
      try {
        return await callback({ name })
      } finally {
        held.delete(name)
      }
    },
  }
}

/** localStorage as a Map that can list its keys. */
function memoryStorage(): ScanStorage & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    get length() {
      return data.size
    },
    key: (index) => [...data.keys()][index] ?? null,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
}

/** sessionStorage: a Map per tab. */
const tabStorage = (id?: string) => {
  const data = new Map<string, string>(id ? [[TAB_ID_STORAGE_KEY, id]] : [])
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  }
}

describe('the old paths', () => {
  it('re-export the layer\'s queue, so the chat store and the wizard keep their imports', async () => {
    const layer = await import('#layers/chat/app/utils/queue')
    const saveQueue = await import('@/data/saveQueue')
    const ownership = await import('@/data/queueOwnership')
    expect(saveQueue.createSaveQueue).toBe(layer.createSaveQueue)
    expect(saveQueue.parseStoredQueue).toBe(layer.parseStoredQueue)
    expect(ownership.tryHold).toBe(layer.tryHold)
  })

  it('keep the tab id where it has always been in sessionStorage (`trappist.tabId`), so a reload finds its queue', async () => {
    const ownership = await import('@/data/queueOwnership')
    expect(ownership.TAB_ID_STORAGE_KEY).toBe('trappist.tabId')
    const tab = tabStorage()
    const claimed = await ownership.claimQueue({ storage: memoryStorage(), locks: fakeLocks(), tabStorage: tab, prefix: 'trappist.chatQueue.m1', newId: () => 'tab1' })
    expect(claimed.key).toBe('trappist.chatQueue.m1.tab1')
    expect(tab.data.get('trappist.tabId')).toBe('tab1')
    expect(tab.data.has(TAB_ID_STORAGE_KEY)).toBe(false)
    claimed.release()
  })

  it('give the layer its own default tab key, for an app that names none', async () => {
    const tab = tabStorage()
    const claimed = await claimQueue({ storage: memoryStorage(), locks: fakeLocks(), tabStorage: tab, prefix: 'app.queue.m1', newId: () => 'tab9' })
    expect(tab.data.get(TAB_ID_STORAGE_KEY)).toBe('tab9')
    claimed.release()
  })
})
