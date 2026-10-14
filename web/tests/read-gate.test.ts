import { describe, expect, it } from 'vitest'
import { createReadGate } from '@/utils/readGate'

/**
 * One read for many callers (`utils/readGate.ts`, r10): the stores share a read on its way and skip one that is
 * still fresh, so the tab bar, the live channel's resync and a page's return to the foreground do not each ask
 * the database for the same thing. Pure: a hand-held clock, no stack.
 */

function clock(start = 1_000) {
  let t = start
  return { now: () => t, tick: (ms: number) => (t += ms) }
}

/** A read that answers when told to, and counts how often it was asked. */
function deferredRead(answer: boolean | void = undefined) {
  let calls = 0
  const pending: Array<() => void> = []
  const read = () => {
    calls++
    return new Promise<boolean | void>((resolve) => pending.push(() => resolve(answer)))
  }
  return {
    read,
    calls: () => calls,
    answer: async () => {
      pending.splice(0).forEach((done) => done())
      await Promise.resolve()
      await Promise.resolve()
    },
  }
}

describe('a read gate', () => {
  it('hands a caller the read already on its way instead of starting another', async () => {
    const gate = createReadGate(60_000)
    const r = deferredRead()
    const first = gate.run('inbox', r.read)
    const second = gate.run('inbox', r.read)
    expect(r.calls()).toBe(1)
    expect(second).toBe(first)
    await r.answer()
    await Promise.all([first, second])
  })

  it('skips a read while the last one is fresh, and reads again once it is not', async () => {
    const c = clock()
    const gate = createReadGate(5_000, c.now)
    let calls = 0
    const read = async () => void calls++
    await gate.run('k', read)
    await gate.run('k', read)
    expect(calls).toBe(1)
    expect(gate.fresh('k')).toBe(true)
    c.tick(4_999)
    await gate.run('k', read)
    expect(calls).toBe(1)
    c.tick(1)
    expect(gate.fresh('k')).toBe(false)
    await gate.run('k', read)
    expect(calls).toBe(2)
  })

  it('keeps keys apart', async () => {
    const gate = createReadGate(60_000)
    let calls = 0
    const read = async () => void calls++
    await gate.run('anna', read)
    await gate.run('bea', read)
    await gate.run('anna', read)
    expect(calls).toBe(2)
  })

  it('reads anyway when forced, but still shares a read on its way', async () => {
    const gate = createReadGate(60_000)
    let calls = 0
    await gate.run('k', async () => void calls++)
    await gate.run('k', async () => void calls++, { force: true })
    expect(calls).toBe(2)

    const r = deferredRead()
    const running = gate.run('k', r.read, { force: true })
    const forced = gate.run('k', r.read, { force: true })
    expect(forced).toBe(running)
    expect(r.calls()).toBe(1)
    await r.answer()
  })

  it('does not count a read that answered false: the next call reads again', async () => {
    const gate = createReadGate(60_000)
    let calls = 0
    await gate.run('k', async () => (calls++, false))
    await gate.run('k', async () => (calls++, false))
    expect(calls).toBe(2)
    expect(gate.fresh('k')).toBe(false)
  })

  it('forgets one key: the next call reads, even if a read from before is still on its way', async () => {
    const gate = createReadGate(60_000)
    let calls = 0
    await gate.run('k', async () => void calls++)
    gate.forget('k')
    await gate.run('k', async () => void calls++)
    expect(calls).toBe(2)

    // A read that started before something changed does not make the key fresh when it lands.
    const r = deferredRead()
    gate.forget('k')
    const old = gate.run('k', r.read)
    gate.forget('k')
    await r.answer()
    await old
    expect(gate.fresh('k')).toBe(false)
  })

  it('forgets everything for another member: nothing on its way is shared any more', async () => {
    const gate = createReadGate(60_000)
    const r = deferredRead()
    const before = gate.run('k', r.read)
    gate.forget()
    const after = gate.run('k', r.read)
    expect(after).not.toBe(before)
    expect(r.calls()).toBe(2)
    await r.answer()
    await Promise.all([before, after])
  })

  it('lets a failing read fail its callers and leaves the key unread', async () => {
    const gate = createReadGate(60_000)
    await expect(gate.run('k', async () => Promise.reject(new Error('offline')))).rejects.toThrow('offline')
    await expect(
      gate.run('k', () => {
        throw new Error('at once')
      }),
    ).rejects.toThrow('at once')
    expect(gate.fresh('k')).toBe(false)
    let calls = 0
    await gate.run('k', async () => void calls++)
    expect(calls).toBe(1)
  })
})
