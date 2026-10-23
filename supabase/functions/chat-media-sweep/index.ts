// Edge Function `chat-media-sweep`: removes chat pictures whose message is gone, the Feed's photos whose post is
// gone and replaced or orphaned group pictures (the buckets chat-media, feed-media and chat-group-photos, one after the other).
//
// Called by the database only (pg_net: the triggers on messages and the hourly
// pg_cron job sweep-chat-media, through chat_media_sweep_kick()) with the
// shared secret in `x-sweep-secret`; JWT verification is off for this function
// (supabase/config.toml), the secret is the check. It asks the database what
// to remove (chat_media_sweep_batch(bucket): queued objects of deleted messages or posts, and
// uploads older than a day nothing points at), removes them through the
// Storage API (the database may not delete storage objects itself: the file
// would stay behind), and reports what went (chat_media_sweep_done).
//
// Environment (README: "Production: sweeping chat pictures"):
//   CHAT_MEDIA_SWEEP_SECRET   the same value as Vault's chat_media_sweep_secret
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY  provided by the runtime

import { removedNames, secretsMatch, sweep } from './sweep.ts'

const BUCKETS = ['chat-media', 'feed-media', 'chat-group-photos'] as const
const env = (name: string) => Deno.env.get(name) ?? ''

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function serviceHeaders(): Record<string, string> {
  const key = env('SUPABASE_SERVICE_ROLE_KEY')
  return { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
}

/** A database function as the service role (PostgREST). */
async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${env('SUPABASE_URL')}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: serviceHeaders(),
    body: JSON.stringify(args),
  })
  if (!res.ok) throw new Error(`${name}: ${res.status} ${await res.text()}`)
  const text = await res.text()
  return (text ? JSON.parse(text) : null) as T
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })

  const secret = env('CHAT_MEDIA_SWEEP_SECRET')
  if (!secret || !(await secretsMatch(req.headers.get('x-sweep-secret') ?? '', secret))) {
    return json(401, { error: 'unauthorized' })
  }

  try {
    let removed = 0
    let rounds = 0
    for (const bucket of BUCKETS) {
      const result = await sweep({
        batch: async (limit) => (await rpc<string[] | null>('chat_media_sweep_batch', { p_limit: limit, p_bucket: bucket })) ?? [],
        remove: async (paths) => {
          // The Storage API's bulk delete; it answers with the objects it removed.
          const res = await fetch(`${env('SUPABASE_URL')}/storage/v1/object/${bucket}`, {
            method: 'DELETE',
            headers: serviceHeaders(),
            body: JSON.stringify({ prefixes: paths }),
          })
          if (!res.ok) throw new Error(`storage: ${res.status} ${await res.text()}`)
          return removedNames(await res.json().catch(() => []))
        },
        done: async (paths) => {
          await rpc('chat_media_sweep_done', { p_paths: paths })
        },
      })
      removed += result.removed
      rounds += result.rounds
    }
    return json(200, { status: 'ok', removed, rounds })
  } catch (error) {
    // Nothing is lost: what was not removed is named again by the next run.
    const message = error instanceof Error ? error.message : String(error)
    return json(500, { status: 'error', error: message.slice(0, 500) })
  }
})
