// The sweep of chat-media (pure logic; index.ts wires it to the database and
// the Storage API, web/tests/chat-media-sweep.test.ts runs it with fakes).

/** What the sweep needs from the outside. */
export type SweepDeps = {
  /** public.chat_media_sweep_batch(p_limit): the objects to remove now. */
  batch(limit: number): Promise<string[]>
  /** Removes the objects through the Storage API; the names it reports removed. */
  remove(paths: string[]): Promise<string[]>
  /** public.chat_media_sweep_done(p_paths): forgets the removed queued paths. */
  done(paths: string[]): Promise<void>
}

export type SweepResult = { removed: number; rounds: number }

export const BATCH_LIMIT = 200
export const MAX_ROUNDS = 10

/**
 * Takes batches until the database names nothing more, a batch was the last
 * (shorter than the limit) or nothing in it could be removed (so a path the
 * Storage API keeps refusing cannot loop). A run is bounded to MAX_ROUNDS
 * batches; the hourly job picks up the rest.
 */
export async function sweep(deps: SweepDeps, limit = BATCH_LIMIT, maxRounds = MAX_ROUNDS): Promise<SweepResult> {
  let removed = 0
  let rounds = 0
  while (rounds < maxRounds) {
    const paths = await deps.batch(limit)
    if (paths.length === 0) break
    rounds++
    const gone = await deps.remove(paths)
    if (gone.length > 0) await deps.done(gone)
    removed += gone.length
    if (paths.length < limit || gone.length === 0) break
  }
  return { removed, rounds }
}

/** The names in the Storage API's answer to a bulk delete ([{ name, … }]). */
export function removedNames(answer: unknown): string[] {
  if (!Array.isArray(answer)) return []
  return answer
    .map((entry) => (entry && typeof entry === 'object' ? (entry as { name?: unknown }).name : undefined))
    .filter((name): name is string => typeof name === 'string')
}

/** Constant-time comparison of the shared secret (compares digests, not the strings). */
export async function secretsMatch(given: string, expected: string): Promise<boolean> {
  const enc = new TextEncoder()
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(given)),
    crypto.subtle.digest('SHA-256', enc.encode(expected)),
  ])
  const x = new Uint8Array(a)
  const y = new Uint8Array(b)
  let diff = 0
  for (let i = 0; i < x.length; i++) diff |= x[i]! ^ y[i]!
  return diff === 0 && expected.length > 0
}
