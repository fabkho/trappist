import { describe, expect, it } from 'vitest'
import { removedNames, secretsMatch, sweep, type SweepDeps } from '../../supabase/functions/chat-media-sweep/sweep'

// The sweep of chat-media (supabase/functions/chat-media-sweep/sweep.ts): what
// it asks the database, removes through the Storage API and reports back.
// The database side is pgTAP (supabase/tests/chat_media_sweep_test.sql). No stack needed.

/** A fake outside: `queue` is what the database names, `refuse` what the Storage API will not remove. */
function fake(queue: string[], refuse: string[] = []) {
  const log = { batches: 0, removed: [] as string[], done: [] as string[][] }
  const deps: SweepDeps = {
    async batch(limit) {
      log.batches++
      return queue.filter((p) => !log.removed.includes(p)).slice(0, limit)
    },
    async remove(paths) {
      const gone = paths.filter((p) => !refuse.includes(p))
      log.removed.push(...gone)
      return gone
    },
    async done(paths) {
      log.done.push(paths)
    },
  }
  return { deps, log }
}

describe('sweep', () => {
  it('removes what the database names and reports it', async () => {
    const { deps, log } = fake(['a/b/1.jpg', 'a/b/2.gif'])
    expect(await sweep(deps, 200)).toEqual({ removed: 2, rounds: 1 })
    expect(log.removed).toEqual(['a/b/1.jpg', 'a/b/2.gif'])
    expect(log.done).toEqual([['a/b/1.jpg', 'a/b/2.gif']])
  })

  it('does nothing when there is nothing', async () => {
    const { deps, log } = fake([])
    expect(await sweep(deps)).toEqual({ removed: 0, rounds: 0 })
    expect(log.done).toEqual([])
  })

  it('takes another batch while the last one was full', async () => {
    const paths = ['p/1', 'p/2', 'p/3', 'p/4', 'p/5']
    const { deps, log } = fake(paths)
    expect(await sweep(deps, 2)).toEqual({ removed: 5, rounds: 3 })
    expect(log.removed).toEqual(paths)
  })

  it('stops when nothing in a batch could be removed, so a refused path cannot loop', async () => {
    const { deps, log } = fake(['p/1', 'p/2'], ['p/1', 'p/2'])
    expect(await sweep(deps, 2)).toEqual({ removed: 0, rounds: 1 })
    expect(log.batches).toBe(1)
    expect(log.done).toEqual([])
  })

  it('reports only what was removed', async () => {
    const { deps, log } = fake(['p/1', 'p/2'], ['p/2'])
    expect(await sweep(deps, 200)).toEqual({ removed: 1, rounds: 1 })
    expect(log.done).toEqual([['p/1']])
  })

  it('is bounded to a number of rounds', async () => {
    let calls = 0
    const deps: SweepDeps = {
      batch: async () => [`p/${calls++}`],
      remove: async (paths) => paths,
      done: async () => {},
    }
    expect((await sweep(deps, 1, 4)).rounds).toBe(4)
  })

  it('lets a failing Storage API surface, so the caller answers an error', async () => {
    const deps: SweepDeps = {
      batch: async () => ['p/1'],
      remove: async () => {
        throw new Error('storage: 500')
      },
      done: async () => {},
    }
    await expect(sweep(deps)).rejects.toThrow('storage: 500')
  })
})

describe('removedNames', () => {
  it('reads the names from the Storage API answer', () => {
    expect(removedNames([{ name: 'a/b/1.jpg', id: 'x' }, { name: 'a/b/2.gif' }])).toEqual(['a/b/1.jpg', 'a/b/2.gif'])
  })
  it('reads anything else as nothing removed', () => {
    expect(removedNames(null)).toEqual([])
    expect(removedNames({ message: 'no' })).toEqual([])
    expect(removedNames([null, 'x', { id: 1 }])).toEqual([])
  })
})

describe('secretsMatch', () => {
  it('accepts the secret only', async () => {
    expect(await secretsMatch('s3cret', 's3cret')).toBe(true)
    expect(await secretsMatch('other', 's3cret')).toBe(false)
    expect(await secretsMatch('', '')).toBe(false)
  })
})
