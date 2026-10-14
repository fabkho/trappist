import { describe, expect, it } from 'vitest'
import {
  answerFor,
  answerUnsupported,
  brevoRequest,
  deliver,
  isResendDailyCap,
  mailFor,
  PROVIDER_ORDER,
  reportRequest,
  reportTrouble,
  troubleFor,
  resendRequest,
  SENDER,
  type DeliverOptions,
  type Mail,
} from '../../supabase/functions/send-auth-email/delivery'
import { html as TEMPLATE_HTML, subject as TEMPLATE_SUBJECT } from '../../supabase/functions/send-auth-email/magic_link'
import { readFileSync } from 'node:fs'
import { translateAuthError } from '../app/data/auth'

// The Send Email Hook's decisions (docs/plans/mail-fallback.md, supabase/functions/send-auth-email/delivery.ts):
// Resend first, Brevo when Resend did not send, a 502 when nobody did. Fake keys and a stub `fetch`: nothing
// here reaches a provider.

const MAIL: Mail = { to: 'nina@example.test', subject: 'Dein Anmelde-Code für Bookretreats', html: '<p>482913</p>' }
const KEYS = { resend: 're_fake_key', brevo: 'xkeysib-fake-key' }

type Reply = { status: number; body?: unknown } | Error
/** A fetch that answers per host in turn and remembers what it was asked. */
function stub(replies: { resend?: Reply[]; brevo?: Reply[] }) {
  const calls: { host: string; init: RequestInit }[] = []
  const queue = { resend: [...(replies.resend ?? [])], brevo: [...(replies.brevo ?? [])] }
  const fetcher = (async (url: string | URL | Request, init?: RequestInit) => {
    const host = new URL(String(url)).host
    calls.push({ host, init: init ?? {} })
    const reply = (host === 'api.resend.com' ? queue.resend : queue.brevo).shift() ?? { status: 500 }
    if (reply instanceof Error) throw reply
    return new Response(reply.body === undefined ? '' : JSON.stringify(reply.body), { status: reply.status })
  }) as typeof fetch
  return { calls, options: { keys: KEYS, fetch: fetcher } satisfies DeliverOptions }
}

const DAILY = { status: 429, body: { statusCode: 429, name: 'daily_quota_exceeded', message: 'You have exceeded your daily email sending quota.' } }

describe('Resend’s daily cap', () => {
  it('is a 429 named daily_quota_exceeded, as Resend documents it', () => {
    expect(isResendDailyCap(429, DAILY.body)).toBe(true)
  })

  it('is nothing else: other 429s, other statuses, an answer that is no JSON', () => {
    expect(isResendDailyCap(429, { name: 'rate_limit_exceeded' })).toBe(false)
    expect(isResendDailyCap(429, { name: 'monthly_quota_exceeded' })).toBe(false)
    expect(isResendDailyCap(403, { name: 'daily_quota_exceeded' })).toBe(false)
    expect(isResendDailyCap(500, { name: 'application_error' })).toBe(false)
    expect(isResendDailyCap(429, null)).toBe(false)
    expect(isResendDailyCap(429, 'daily_quota_exceeded')).toBe(false)
  })
})

describe('the provider order', () => {
  it('is Resend, then Brevo, and nothing else', () => {
    expect(PROVIDER_ORDER).toEqual(['resend', 'brevo'])
  })

  it('a working Resend is the only one asked', async () => {
    const { calls, options } = stub({ resend: [{ status: 200, body: { id: 'x' } }] })
    const result = await deliver(MAIL, options)
    expect(result).toMatchObject({ ok: true, provider: 'resend' })
    expect(calls.map((c) => c.host)).toEqual(['api.resend.com'])
  })

  it('Resend’s daily cap sends the same mail through Brevo', async () => {
    const { calls, options } = stub({ resend: [DAILY], brevo: [{ status: 201, body: { messageId: '<1@x>' } }] })
    const result = await deliver(MAIL, options)
    expect(result).toMatchObject({ ok: true, provider: 'brevo' })
    expect(result.attempts.map((a) => `${a.provider}:${a.reason}`)).toEqual(['resend:daily_quota_exceeded', 'brevo:sent'])
    expect(calls.map((c) => c.host)).toEqual(['api.resend.com', 'api.brevo.com'])
  })

  it.each([
    ['a 500', { status: 500, body: { name: 'application_error' } }],
    ['a 503 with no body', { status: 503 }],
    ['a refused key', { status: 401, body: { name: 'missing_api_key' } }],
    ['a network error', new TypeError('fetch failed')],
    ['a timeout', Object.assign(new Error('timed out'), { name: 'TimeoutError' })],
  ] as [string, Reply][])('%s at Resend falls back to Brevo too', async (_name, reply) => {
    const { options } = stub({ resend: [reply], brevo: [{ status: 201 }] })
    expect(await deliver(MAIL, options)).toMatchObject({ ok: true, provider: 'brevo' })
  })

  it('a Resend with no key is skipped, not asked', async () => {
    const { calls, options } = stub({ brevo: [{ status: 201 }] })
    const result = await deliver(MAIL, { ...options, keys: { brevo: KEYS.brevo } })
    expect(result).toMatchObject({ ok: true, provider: 'brevo' })
    expect(result.attempts[0]).toMatchObject({ provider: 'resend', reason: 'no_key', status: null })
    expect(calls.map((c) => c.host)).toEqual(['api.brevo.com'])
  })

  it('both refusing is a failure that says what each one said', async () => {
    const { options } = stub({ resend: [DAILY], brevo: [{ status: 401, body: { code: 'unauthorized', message: 'Key not found' } }] })
    const result = await deliver(MAIL, options)
    expect(result).toMatchObject({ ok: false, provider: null })
    expect(result.attempts.map((a) => `${a.provider}:${a.status}:${a.reason}`)).toEqual([
      'resend:429:daily_quota_exceeded',
      'brevo:401:unauthorized',
    ])
  })

  it('never throws, whatever a provider does', async () => {
    const { options } = stub({ resend: [new Error('boom')], brevo: [new Error('boom')] })
    expect(await deliver(MAIL, options)).toMatchObject({ ok: false })
  })
})

describe('what the function answers', () => {
  it('delivered: an empty 200', async () => {
    const { options } = stub({ resend: [{ status: 200 }] })
    expect(answerFor(await deliver(MAIL, options))).toEqual({ status: 200, body: {} })
  })

  it('both failing: a 502 in Supabase’s error shape, with both reasons and no address or code', async () => {
    const { options } = stub({ resend: [DAILY], brevo: [new TypeError('fetch failed')] })
    const answer = answerFor(await deliver(MAIL, options))
    expect(answer.status).toBe(502)
    expect(answer.body).toEqual({
      error: {
        http_code: 502,
        message: 'The sign-in mail could not be sent (resend: daily_quota_exceeded; brevo: network).',
      },
    })
    expect(JSON.stringify(answer.body)).not.toContain('nina@example.test')
  })
})

describe('what the app makes of the failure', () => {
  it('whatever the providers said, the member reads the app’s own "something went wrong", never a rate-limit or code sentence', async () => {
    for (const [resend, brevo] of [
      [DAILY, { status: 401, body: { code: 'unauthorized' } }],
      [{ status: 429, body: { name: 'rate_limit_exceeded' } }, { status: 429, body: { code: 'too_many_requests' } }],
      [{ status: 429, body: { name: 'monthly_quota_exceeded' } }, new TypeError('fetch failed')],
      [Object.assign(new Error('t'), { name: 'TimeoutError' }), { status: 500 }],
    ] as [Reply, Reply][]) {
      const { options } = stub({ resend: [resend], brevo: [brevo] })
      const { body } = answerFor(await deliver(MAIL, options))
      const message = (body as { error: { message: string } }).error.message
      expect(translateAuthError(message)).toBe('Da ist etwas schiefgegangen. Bitte versuch es noch einmal.')
    }
  })
})

describe('the requests to the providers', () => {
  it('Resend: bearer key, the sender of today’s SMTP path, the mail as given', () => {
    const init = resendRequest(MAIL, 'k')
    expect(init.headers).toMatchObject({ Authorization: 'Bearer k' })
    expect(JSON.parse(String(init.body))).toEqual({
      from: 'Bookretreats <login@bookretreats-with-nina.com>',
      to: [MAIL.to],
      subject: MAIL.subject,
      html: MAIL.html,
    })
  })

  it('Brevo: `api-key` header, the same sender, subject and HTML', () => {
    const init = brevoRequest(MAIL, 'k')
    expect(init.headers).toMatchObject({ 'api-key': 'k' })
    expect(JSON.parse(String(init.body))).toEqual({
      sender: SENDER,
      to: [{ email: MAIL.to }],
      subject: MAIL.subject,
      htmlContent: MAIL.html,
    })
  })

  it('the sender is the one deploy/supabase/config.toml has for SMTP', () => {
    const toml = readFileSync(new URL('../../deploy/supabase/config.toml', import.meta.url), 'utf8')
    expect(toml).toContain(`admin_email = "${SENDER.email}"`)
    expect(toml).toContain(`sender_name = "${SENDER.name}"`)
  })
})

describe('the event Supabase posts', () => {
  const template = { subject: 'S', html: '<b>{{ .Token }}</b><i>{{ .Token }}</i>' }
  const event = (type: string, extra: Record<string, unknown> = {}) => ({
    user: { email: 'nina@example.test' },
    email_data: { token: '482913', token_hash: 'h', email_action_type: type, ...extra },
  })

  it.each(['magiclink', 'signup'])('%s: the repo’s template with the six digits in', (type) => {
    expect(mailFor(event(type), template)).toEqual({ to: 'nina@example.test', subject: 'S', html: '<b>482913</b><i>482913</i>' })
  })

  it('the real template: the same HTML as supabase/templates, the code in place of `{{ .Token }}`', () => {
    const file = readFileSync(new URL('../../supabase/templates/magic_link.html', import.meta.url), 'utf8')
    expect(TEMPLATE_HTML).toBe(file)
    const mail = mailFor(event('magiclink'), { subject: TEMPLATE_SUBJECT, html: TEMPLATE_HTML })
    expect(mail).toMatchObject({ subject: 'Dein Anmelde-Code für Bookretreats' })
    const sent = (mail as Mail).html
    expect(sent).not.toContain('{{')
    expect(sent.match(/482913/g)).toHaveLength(2) // the preheader and the code
  })

  it('anything else Supabase may ask for is refused, in Supabase’s error shape', () => {
    for (const type of ['recovery', 'invite', 'email_change', 'reauthentication', '']) {
      const problem = mailFor(event(type), template)
      expect(problem).toMatchObject({ error: 'unsupported_action' })
      expect(answerUnsupported(problem as { error: string; action: string }).status).toBe(400)
    }
  })

  it('no address or no six digits is refused, not mailed', () => {
    expect(mailFor({ user: {}, email_data: event('magiclink').email_data }, template)).toMatchObject({ error: 'no_address' })
    expect(mailFor(event('magiclink', { token: '' }), template)).toMatchObject({ error: 'no_token' })
    expect(mailFor(event('magiclink', { token: '12 34' }), template)).toMatchObject({ error: 'no_token' })
  })
})

describe('telling the Orga', () => {
  const ACCOUNT = '0b8a7b0c-1111-4222-8333-444455556666'

  it('nothing to tell when Resend sent it', async () => {
    const { options } = stub({ resend: [{ status: 200 }] })
    expect(troubleFor(await deliver(MAIL, options), ACCOUNT)).toBeNull()
  })

  it('a fallback to Brevo is mail_fallback, with each provider’s status and word and the account id, nothing else', async () => {
    const { options } = stub({ resend: [DAILY], brevo: [{ status: 201 }] })
    const trouble = troubleFor(await deliver(MAIL, options), ACCOUNT)
    expect(trouble).toEqual({
      kind: 'mail_fallback',
      attempts: [
        { provider: 'resend', status: 429, reason: 'daily_quota_exceeded' },
        { provider: 'brevo', status: 201, reason: 'sent' },
      ],
      account: ACCOUNT,
    })
    expect(JSON.stringify(trouble)).not.toContain(MAIL.to)
    expect(JSON.stringify(trouble)).not.toContain('482913')
  })

  it('neither provider sending is mail_failed', async () => {
    const { options } = stub({ resend: [{ status: 503 }], brevo: [new TypeError('fetch failed')] })
    expect(troubleFor(await deliver(MAIL, options), ACCOUNT)).toMatchObject({
      kind: 'mail_failed',
      attempts: [{ provider: 'resend', status: 503, reason: 'http_503' }, { provider: 'brevo', status: null, reason: 'network' }],
    })
  })

  it('an account id that is not a uuid is not passed on', async () => {
    const { options } = stub({ resend: [DAILY], brevo: [{ status: 201 }] })
    const result = await deliver(MAIL, options)
    expect(troubleFor(result, 'nina@example.test')?.account).toBeNull()
    expect(troubleFor(result, undefined)?.account).toBeNull()
  })

  it('the call to the database: the service role key, the function’s arguments', async () => {
    const { options } = stub({ resend: [DAILY], brevo: [{ status: 201 }] })
    const trouble = troubleFor(await deliver(MAIL, options), ACCOUNT)!
    const [url, init] = reportRequest(trouble, { url: 'https://abc.supabase.co/', key: 'service-key' })
    expect(url).toBe('https://abc.supabase.co/rest/v1/rpc/mail_trouble_report')
    expect(init.headers).toMatchObject({ apikey: 'service-key', Authorization: 'Bearer service-key' })
    expect(JSON.parse(String(init.body))).toEqual({ p_kind: 'mail_fallback', p_attempts: trouble.attempts, p_account: ACCOUNT })
  })

  it('reporting never throws and says whether it worked; without a URL or key it does not even try', async () => {
    const trouble = { kind: 'mail_failed' as const, attempts: [], account: null }
    const seen: string[] = []
    const ok = (async (url: string | URL | Request) => (seen.push(String(url)), new Response('null', { status: 200 }))) as typeof fetch
    const refused = (async () => new Response('{}', { status: 404 })) as typeof fetch
    const broken = (async () => {
      throw new TypeError('fetch failed')
    }) as typeof fetch
    expect(await reportTrouble(trouble, { url: 'https://x.test', key: 'k', fetch: ok })).toBe(true)
    expect(await reportTrouble(trouble, { url: 'https://x.test', key: 'k', fetch: refused })).toBe(false)
    expect(await reportTrouble(trouble, { url: 'https://x.test', key: 'k', fetch: broken })).toBe(false)
    expect(await reportTrouble(trouble, { url: '', key: 'k', fetch: ok })).toBe(false)
    expect(seen).toEqual(['https://x.test/rest/v1/rpc/mail_trouble_report'])
  })
})
