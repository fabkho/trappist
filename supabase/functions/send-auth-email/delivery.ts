// What the sign-in mail's delivery decides (Send Email Hook, docs/plans/mail-fallback.md). Plain TypeScript
// without Deno or npm imports, so the web app's Vitest suite reads it too (web/tests/send-auth-email.test.ts):
// the provider order, what "Resend's day is over" looks like, what the function answers when nobody could
// send. `deliver` takes `fetch` and the keys as arguments, so a test hands it a stub and fake secrets.

export type Mail = { to: string; subject: string; html: string }

export type ProviderName = 'resend' | 'brevo'

/** Resend first; Brevo only when Resend did not send. Two providers, no third (the plan says why). */
export const PROVIDER_ORDER: readonly ProviderName[] = ['resend', 'brevo']

/** The sender the SMTP path has today (deploy/supabase/config.toml: admin_email, sender_name). */
export const SENDER = { name: 'Bookretreats', email: 'login@bookretreats-with-nina.com' }

export const RESEND_URL = 'https://api.resend.com/emails'
export const BREVO_URL = 'https://api.brevo.com/v3/smtp/email'

/**
 * Supabase gives a hook 5 s for everything, retries included, so each provider gets 2 s: a hung Resend still
 * leaves Brevo its turn, and the answer is out before Supabase gives up.
 */
export const PROVIDER_TIMEOUT_MS = 2000

/**
 * Resend's daily cap (free plan: 100 a day, UTC calendar day): HTTP 429 and an error body whose `name` is
 * `daily_quota_exceeded` (resend.com/docs/api-reference/errors, "daily_quota_exceeded"; also
 * resend.com/docs/api-reference/rate-limit, "Email Quotas"). A 429 `rate_limit_exceeded` (too many requests a
 * second) and `monthly_quota_exceeded` are other errors: they fall back too, but are not named "daily cap".
 */
export function isResendDailyCap(status: number, body: unknown): boolean {
  if (status !== 429) return false
  const name = (body as { name?: unknown } | null)?.name
  return name === 'daily_quota_exceeded'
}

// ------------------------------------------------------------- Resend's own quota

export const DAILY_QUOTA_HEADER = 'x-resend-daily-quota'
export const MONTHLY_QUOTA_HEADER = 'x-resend-monthly-quota'

/**
 * What Resend's answer says about its own quota, read from the headers of the send itself — the same headers on a
 * `200` and on a refusal (docs "Usage Limits", resend.com/docs/api-reference/rate-limit, "Email Quotas → Response
 * Headers"): `x-resend-daily-quota` is "Your used daily email sending quota. Only sent to free plan users." and
 * `x-resend-monthly-quota` is "Your used monthly email sending quota". The docs therefore name the **used** count
 * and no limit: each number is `{ used, limit }` with `limit` null unless the answer itself spells one out (a
 * `37/100` value, which the docs do not promise). `null` for a whole number is "Resend's answer carried none" — a
 * daily number exists on the free plan only, so a team with a sending subscription has no daily cap — never a zero,
 * and never something invented.
 */
export type QuotaCount = { used: number; limit: number | null }
export type Quota = { daily: QuotaCount | null; monthly: QuotaCount | null }

/** What of an answer the quota is read from: a `Response`'s `headers` satisfy this, and so does a test's own map. */
export type QuotaHeaders = { get(name: string): string | null }

/** One header: `37`, or the used half of a `37/100` pair (whose second half, when it is a number, is the limit). */
function quotaCount(value: string | null): QuotaCount | null {
  const [used = '', limit = ''] = (value ?? '').split('/')
  if (!/^\d{1,12}$/.test(used.trim())) return null
  return { used: Number(used), limit: /^\d{1,12}$/.test(limit.trim()) ? Number(limit) : null }
}

/** The two numbers of an answer. A header that is missing, empty or no number is null, not 0. */
export function resendQuota(headers: QuotaHeaders): Quota {
  return {
    daily: quotaCount(headers.get(DAILY_QUOTA_HEADER)),
    monthly: quotaCount(headers.get(MONTHLY_QUOTA_HEADER)),
  }
}

/** Only Resend reports a quota; Brevo's attempts have none. Nothing answered at all: two nulls, not nothing. */
function quotaOf(provider: ProviderName, headers?: QuotaHeaders): Quota | null {
  if (provider !== 'resend') return null
  return headers ? resendQuota(headers) : { daily: null, monthly: null }
}

/** One provider tried: what it answered, in a word that is safe to log and to hand back (no address, no code). */
export type Attempt = {
  provider: ProviderName
  ok: boolean
  /** The HTTP status; null when nothing was answered (network, timeout, no key). */
  status: number | null
  /** `sent`, `daily_quota_exceeded`, the provider's own error name, `http_<status>`, `timeout`, `network`, `no_key`. */
  reason: string
  /** Resend's own quota, as its answer carried it (`resendQuota`); null for Brevo, which reports none. */
  quota: Quota | null
}

export type Delivery = { ok: boolean; provider: ProviderName | null; attempts: Attempt[] }

export type DeliverOptions = {
  keys: { resend?: string; brevo?: string }
  fetch: typeof fetch
  /** Local tests only: where the providers are (a stub on this machine). */
  urls?: { resend?: string; brevo?: string }
  timeoutMs?: number
}

export function resendRequest(mail: Mail, key: string): RequestInit {
  return {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: `${SENDER.name} <${SENDER.email}>`,
      to: [mail.to],
      subject: mail.subject,
      html: mail.html,
    }),
  }
}

export function brevoRequest(mail: Mail, key: string): RequestInit {
  return {
    method: 'POST',
    headers: { 'api-key': key, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      sender: SENDER,
      to: [{ email: mail.to }],
      subject: mail.subject,
      htmlContent: mail.html,
    }),
  }
}

/** The word for a refused request: Resend's daily cap by name, else the provider's own error name, else the status. */
function refusal(provider: ProviderName, status: number, body: unknown): string {
  if (provider === 'resend' && isResendDailyCap(status, body)) return 'daily_quota_exceeded'
  const named = (body as { name?: unknown; code?: unknown } | null)?.name ?? (body as { code?: unknown } | null)?.code
  return typeof named === 'string' && /^[a-z0-9_]{1,60}$/i.test(named) ? named : `http_${status}`
}

async function attempt(provider: ProviderName, mail: Mail, options: DeliverOptions): Promise<Attempt> {
  const key = options.keys[provider]
  if (!key) return { provider, ok: false, status: null, reason: 'no_key', quota: quotaOf(provider) }
  const url = options.urls?.[provider] || (provider === 'resend' ? RESEND_URL : BREVO_URL)
  const init = provider === 'resend' ? resendRequest(mail, key) : brevoRequest(mail, key)
  try {
    const res = await options.fetch(url, { ...init, signal: AbortSignal.timeout(options.timeoutMs ?? PROVIDER_TIMEOUT_MS) })
    // Read before the body: a refusal carries the same quota headers as a send that worked.
    const quota = quotaOf(provider, res.headers)
    if (res.ok) return { provider, ok: true, status: res.status, reason: 'sent', quota }
    const body = await res.json().catch(() => null)
    return { provider, ok: false, status: res.status, reason: refusal(provider, res.status, body), quota }
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')
    return { provider, ok: false, status: null, reason: timedOut ? 'timeout' : 'network', quota: quotaOf(provider) }
  }
}

/** Tries the providers in order and stops at the first that accepts the mail. Never throws. */
export async function deliver(mail: Mail, options: DeliverOptions): Promise<Delivery> {
  const attempts: Attempt[] = []
  for (const provider of PROVIDER_ORDER) {
    const result = await attempt(provider, mail, options)
    attempts.push(result)
    if (result.ok) return { ok: true, provider, attempts }
  }
  return { ok: false, provider: null, attempts }
}

/** One number as the log line spells it: `37`, `37/100` when the answer named both, `none` when it named none. */
function quotaWord(count: QuotaCount | null): string {
  if (!count) return 'none'
  return count.limit === null ? String(count.used) : `${count.used}/${count.limit}`
}

/** Resend's numbers for the log line: `daily=37 monthly=412`; a number the answer did not carry says `none`. */
export function quotaWords(quota: Quota): string {
  return `daily=${quotaWord(quota.daily)} monthly=${quotaWord(quota.monthly)}`
}

/** One provider's word, with Resend's own quota when it is Resend's: `resend=sent daily=37 monthly=412`. */
export function attemptWords(attempt: Attempt): string {
  const word = `${attempt.provider}=${attempt.reason}`
  return attempt.quota ? `${word} ${quotaWords(attempt.quota)}` : word
}

/** What the log line holds between its brackets: one entry per provider tried (`resend=sent daily=37 monthly=412`). */
export function attemptsWords(result: Delivery): string {
  return result.attempts.map(attemptWords).join(' ')
}

/**
 * What the function answers Supabase. An empty 200 is "delivered" (with the hook on, the answer is the
 * delivery). When nobody could send, a 502 with Supabase's `{ error: { http_code, message } }`: Supabase then
 * reports the failure to the app (the "mail could not be sent" sentence) instead of letting a member wait for
 * a code that never comes. No `retry-after` header on purpose: Supabase retries only a 429/503 that carries one,
 * and a retry would spend the 5 s budget on providers that just said no.
 */
export function answerFor(result: Delivery): { status: number; body: unknown } {
  if (result.ok) return { status: 200, body: {} }
  const why = result.attempts.map((a) => `${a.provider}: ${a.reason}`).join('; ')
  return {
    status: 502,
    body: { error: { http_code: 502, message: `The sign-in mail could not be sent (${why}).` } },
  }
}

// ------------------------------------------------------------- telling the Orga

/**
 * What the database is told so the Orga hears of it (`mail_trouble_report`, docs/plans/mail-fallback.md, "Telling the
 * Orga"): a Protokoll line and a push to the admins. Only when Resend did not do it alone.
 */
export type Trouble = {
  /** `mail_fallback`: Brevo took over. `mail_failed`: neither sent. */
  kind: 'mail_fallback' | 'mail_failed'
  /** Provider, status and word of each attempt: nothing else (no address, no code). */
  attempts: { provider: ProviderName; status: number | null; reason: string }[]
  /** The recipient's account id when the event named one: the one thing about her that is kept. */
  account: string | null
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Null when the first provider sent it: that is the normal case and says nothing to anybody. */
export function troubleFor(result: Delivery, account: unknown): Trouble | null {
  if (result.ok && result.provider === PROVIDER_ORDER[0]) return null
  return {
    kind: result.ok ? 'mail_fallback' : 'mail_failed',
    attempts: result.attempts.map(({ provider, status, reason }) => ({ provider, status, reason })),
    account: typeof account === 'string' && UUID.test(account) ? account : null,
  }
}

export type ReportOptions = {
  /** The project's API (`SUPABASE_URL`), without a trailing slash. */
  url: string
  /** The service role key: the only key that may call the function. */
  key: string
  fetch: typeof fetch
  timeoutMs?: number
}

/** The database function as PostgREST takes it. */
export function reportRequest(trouble: Trouble, options: Pick<ReportOptions, 'url' | 'key'>): [string, RequestInit] {
  return [
    `${options.url.replace(/\/+$/, '')}/rest/v1/rpc/mail_trouble_report`,
    {
      method: 'POST',
      headers: { apikey: options.key, Authorization: `Bearer ${options.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_kind: trouble.kind, p_attempts: trouble.attempts, p_account: trouble.account }),
    },
  ]
}

/** Tells the database. Best effort: the answer to Supabase never waits for it and never depends on it. Never throws. */
export async function reportTrouble(trouble: Trouble, options: ReportOptions): Promise<boolean> {
  if (!options.url || !options.key) return false
  try {
    const [url, init] = reportRequest(trouble, options)
    const res = await options.fetch(url, { ...init, signal: AbortSignal.timeout(options.timeoutMs ?? 3000) })
    return res.ok
  } catch {
    return false
  }
}

// ------------------------------------------------------------- the event

/** The two kinds of mail the app's sign-in asks for: the code for a returning member, and for a signup (README, "Auth and database settings"). */
export const SIGN_IN_ACTIONS: readonly string[] = ['magiclink', 'signup']

const TOKEN_PLACEHOLDER = '{{ .Token }}'

/**
 * The sign-in mail for an event, or null when Supabase asked for another kind (recovery, invite, email change,
 * reauthentication): this app has none of those flows and no template for them, so the function says so
 * (answerUnsupported) instead of sending a mail nobody designed. The HTML is the repo's own template (the
 * generated `magic_link.ts`), with the six digits where Supabase would have put them.
 */
export function mailFor(
  event: { user?: { email?: unknown }; email_data?: { token?: unknown; email_action_type?: unknown } },
  template: { subject: string; html: string },
): Mail | { error: 'unsupported_action' | 'no_address' | 'no_token'; action: string } {
  const action = String(event.email_data?.email_action_type ?? '')
  if (!SIGN_IN_ACTIONS.includes(action)) return { error: 'unsupported_action', action }
  const to = event.user?.email
  if (typeof to !== 'string' || !to.includes('@')) return { error: 'no_address', action }
  const token = event.email_data?.token
  if (typeof token !== 'string' || !/^\d{4,10}$/.test(token)) return { error: 'no_token', action }
  return { to, subject: template.subject, html: template.html.replaceAll(TOKEN_PLACEHOLDER, token) }
}

/** The answer for an event the function will not mail: a 400 in Supabase's error shape. */
export function answerUnsupported(problem: { error: string; action: string }): { status: number; body: unknown } {
  return {
    status: 400,
    body: { error: { http_code: 400, message: `No sign-in mail for this event (${problem.error}: ${problem.action || 'none'}).` } },
  }
}
