/**
 * What leaves the phone for Sentry (docs: README „Sentry“, Datenschutzerklärung). Framework-free and without
 * the SDK, so Vitest drives it in plain Node and the app loads it only together with Sentry.
 *
 * The rule: an event says WHAT broke and WHERE in the code (stack, route pattern, status code, version), never
 * WHO or WHAT she wrote. `scrubEvent` runs as `beforeSend` and `beforeSendTransaction`; it removes the person,
 * the request's headers, cookies, body and query string, the console and the typed text, and rewrites every
 * string that still carries an address, a member id or a URL's query. It never throws: an event it cannot read
 * is dropped (`null`), not sent raw.
 */

const EMAIL = /[^\s@<>"'()[\],;:]+@[^\s@<>"'()[\],;:]+\.[a-z]{2,}/gi
const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi
// `https://host/path?x=1#y` inside a longer string („GET https://…?select=…“): keep up to the path.
const URL_WITH_QUERY = /\b((?:https?|wss?):\/\/[^\s?#"'<>]+)[?#][^\s"'<>]*/gi
// A bare path (`/members/…?tab=x`), only where the whole string is one.
const PATH_WITH_QUERY = /^(\/[^\s?#]*)[?#]\S*$/

/** Keys whose value never goes out, wherever they sit. */
const DROPPED_KEYS = new Set([
  'user',
  'query_string',
  'cookies',
  'headers',
  'http.query',
  'http.fragment',
  'url.query',
  'url.fragment',
  'url.full',
  'server_name',
  'propsData',
])

/** Breadcrumb categories that can hold what she typed or what the app logged. */
const DROPPED_CRUMBS = new Set(['console', 'ui.input'])

export function scrubString(value: string): string {
  return value
    .replace(URL_WITH_QUERY, '$1')
    .replace(PATH_WITH_QUERY, '$1')
    .replace(EMAIL, '[email]')
    .replace(UUID, ':id')
}

function scrubValue(value: unknown, depth: number): unknown {
  if (typeof value === 'string') return scrubString(value)
  if (value === null || typeof value !== 'object' || depth > 12) return value
  if (Array.isArray(value)) return value.map((item) => scrubValue(item, depth + 1))
  const out: Record<string, unknown> = {}
  for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
    if (DROPPED_KEYS.has(key)) continue
    out[key] = scrubValue(inner, depth + 1)
  }
  return out
}

/** The request of an event: the URL without query and hash, nothing else (no body, no cookies, no headers). */
function scrubRequest(request: unknown): unknown {
  if (!request || typeof request !== 'object') return undefined
  const url = (request as { url?: unknown }).url
  return typeof url === 'string' ? { url: scrubString(url.split(/[?#]/)[0] ?? '') } : undefined
}

function scrubBreadcrumbs(crumbs: unknown): unknown {
  if (!Array.isArray(crumbs)) return crumbs
  return crumbs
    .filter((crumb) => !DROPPED_CRUMBS.has((crumb as { category?: string } | null)?.category ?? ''))
    .map((crumb) => {
      const clean = scrubValue(crumb, 0) as Record<string, unknown>
      // A click's `message` is a CSS path through her screen (it can hold a label): the category, the time and
      // the route it happened on stay, the path does not.
      if (clean.category === 'ui.click') delete clean.message
      return clean
    })
}

/**
 * `beforeSend` / `beforeSendTransaction`. Typed loosely on purpose: the SDK's event types stay out of this file.
 * Returns `null` (drop) when the event cannot be cleaned.
 */
export function scrubEvent<T extends object>(event: T): T | null {
  try {
    const source = event as Record<string, unknown>
    const { request, breadcrumbs, user: _user, ...rest } = source
    const cleaned = scrubValue(rest, 0) as Record<string, unknown>
    const scrubbedRequest = scrubRequest(request)
    if (scrubbedRequest) cleaned.request = scrubbedRequest
    if (breadcrumbs !== undefined) cleaned.breadcrumbs = scrubBreadcrumbs(breadcrumbs)
    return cleaned as T
  } catch {
    return null
  }
}
