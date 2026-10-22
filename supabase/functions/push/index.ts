// Edge Function `push` (#18): sends one push event to the recipient's devices.
//
// Called by the database only (pg_net, trigger push_events_dispatch) with
// {"event_ids": ["<uuid>", …]} (one call per statement: a group's message to its members; the older
// {"event_id": "<uuid>"} still works, and answers with that event's outcome) and the shared secret in `x-push-secret`; JWT
// verification is off for this function (supabase/config.toml), the secret is
// the check. It asks the database once more whether the push is still wanted
// (a block, a ban, a switch turned off since), encrypts the payload for each
// device (RFC 8291, aes128gcm), signs the request with VAPID (RFC 8292) and
// posts it to the device's push service (RFC 8030). A device the push service
// answers 404/410 for is forgotten; the event is marked sent or failed.
//
// Environment (README: "Push notifications locally", "Production: enabling push"):
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY  the pair from `npx web-push generate-vapid-keys`
//   VAPID_SUBJECT                        mailto: of the operator (VAPID's contact)
//   PUSH_WEBHOOK_SECRET                  the same value as Vault's push_webhook_secret
//   PUSH_EXTRA_ENDPOINT_HOSTS            local tests only: hosts allowed besides the push services
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY  provided by the runtime

import { ApplicationServer, importVapidKeys, PushMessageError, Urgency } from 'jsr:@negrel/webpush@0.5.0'
import { buildPayload, type Delivery, endpointAllowed, parseHosts, secretsMatch, vapidJwks } from './payload.ts'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** A day: news older than that is no news any more. */
const TTL_SECONDS = 24 * 60 * 60

/** What push_events_dispatch posts at most per call, and how many of them are sent at once. */
const MAX_BATCH = 100
const CONCURRENCY = 10

const env = (name: string) => Deno.env.get(name) ?? ''

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

/** A database function as the service role (PostgREST). */
async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const key = env('SUPABASE_SERVICE_ROLE_KEY')
  const res = await fetch(`${env('SUPABASE_URL')}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  })
  if (!res.ok) throw new Error(`${name}: ${res.status} ${await res.text()}`)
  const text = await res.text()
  return (text ? JSON.parse(text) : null) as T
}

let vapidKeys: Promise<CryptoKeyPair> | null = null
function loadVapidKeys(): Promise<CryptoKeyPair> {
  vapidKeys ??= Promise.resolve()
    .then(() => importVapidKeys(vapidJwks(env('VAPID_PUBLIC_KEY'), env('VAPID_PRIVATE_KEY'))))
    .catch((error) => {
      // Not kept: the next event tries again (after the secrets are fixed).
      vapidKeys = null
      throw error
    })
  return vapidKeys
}

const stripPadding = (value: string) => value.replace(/=+$/, '')

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' })

  const secret = env('PUSH_WEBHOOK_SECRET')
  if (!secret || !(await secretsMatch(req.headers.get('x-push-secret') ?? '', secret))) {
    return json(401, { error: 'unauthorized' })
  }

  const body = await req.json().catch(() => null)

  // Two shapes: {"event_id"} (one event; the answer is that event's) and {"event_ids": [...]} (a statement's events, as
  // push_events_dispatch posts them: one call for a group's message to twenty members; the answer lists each).
  if (body && 'event_ids' in body) {
    const ids = body.event_ids
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_BATCH || !ids.every((id) => typeof id === 'string' && UUID.test(id))) {
      return json(400, { error: 'event_ids_invalid' })
    }
    const results: { event_id: string; status: string; sent?: number }[] = []
    for (let i = 0; i < ids.length; i += CONCURRENCY) {
      const part = ids.slice(i, i + CONCURRENCY) as string[]
      results.push(...(await Promise.all(part.map(async (id) => ({ event_id: id, ...(await handle(id)).body })))))
    }
    return json(200, { status: 'batch', results })
  }

  const eventId = body?.event_id
  if (typeof eventId !== 'string' || !UUID.test(eventId)) return json(400, { error: 'event_id_required' })
  const one = await handle(eventId)
  return json(one.status, one.body)
})

/** One event: asks the database, sends, writes the outcome on the event. Never throws. */
async function handle(eventId: string): Promise<{ status: number; body: Record<string, unknown> }> {
  try {
    const delivery = await rpc<Delivery | null>('push_delivery', { p_event: eventId })
    if (!delivery) return { status: 200, body: { status: 'unknown_or_done' } }

    if (!delivery.wanted) {
      await rpc('push_delivered', { p_event: eventId, p_error: 'not_wanted', p_gone: [] })
      return { status: 200, body: { status: 'not_wanted' } }
    }

    return await send(eventId, delivery)
  } catch (error) {
    // Whatever went wrong (keys, the database, the library) is written on the event, so
    // `select … from push_events` shows it; pg_net does not retry.
    const message = error instanceof Error ? error.message : String(error)
    await rpc('push_delivered', { p_event: eventId, p_error: message.slice(0, 500), p_gone: [] }).catch(() => {})
    return { status: 500, body: { status: 'error', error: message } }
  }
}

async function send(eventId: string, delivery: Delivery): Promise<{ status: number; body: Record<string, unknown> }> {
  const payload = new TextEncoder().encode(JSON.stringify(buildPayload(delivery)))
  const extraHosts = parseHosts(env('PUSH_EXTRA_ENDPOINT_HOSTS'))
  const keys = await loadVapidKeys()
  const subject = env('VAPID_SUBJECT')

  let sent = 0
  const gone: string[] = []
  const errors: string[] = []

  for (const sub of delivery.subscriptions) {
    if (!endpointAllowed(sub.endpoint, extraHosts)) {
      errors.push('endpoint_not_allowed')
      continue
    }
    try {
      // A fresh application-server key per message (RFC 8291 §3.1).
      const server = await ApplicationServer.new({ contactInformation: subject, vapidKeys: keys })
      const subscriber = server.subscribe({
        endpoint: sub.endpoint,
        keys: { p256dh: stripPadding(sub.p256dh), auth: stripPadding(sub.auth) },
      })
      await subscriber.pushMessage(payload.slice().buffer, {
        ttl: TTL_SECONDS,
        urgency: delivery.kind === 'message' || delivery.kind === 'group_message' ? Urgency.High : Urgency.Normal,
      })
      sent++
    } catch (error) {
      if (error instanceof PushMessageError) {
        const status = error.response.status
        await error.response.body?.cancel().catch(() => {})
        if (status === 404 || status === 410) gone.push(sub.id)
        else errors.push(`push_service_${status}`)
      } else {
        errors.push(error instanceof Error ? error.message : String(error))
      }
    }
  }

  const failure = sent > 0 ? null : (errors[0] ?? (gone.length ? 'subscriptions_gone' : 'no_subscriptions'))
  await rpc('push_delivered', { p_event: eventId, p_error: failure, p_gone: gone })
  return { status: 200, body: { status: failure ? 'failed' : 'sent', sent, gone: gone.length, errors } }
}
