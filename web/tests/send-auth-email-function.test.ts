import { spawn } from 'node:child_process'
import { describe, expect, it } from 'vitest'
// @ts-expect-error plain ESM helpers (a script as well), no types
import { post, signedEvent, startFunction, startStubs } from '../../supabase/functions/send-auth-email/local.mjs'

// The Send Email Hook function itself (supabase/functions/send-auth-email/index.ts), started with Deno on a
// private port against stubs of Resend and Brevo and fake secrets: the signature check, the mail it renders
// and the answer it gives. No provider is called. Without Deno this file is skipped and says so.

const hasDeno = await new Promise<boolean>((resolve) => {
  const probe = spawn('deno', ['--version'], { stdio: 'ignore' })
  probe.on('error', () => resolve(false))
  probe.on('exit', (code) => resolve(code === 0))
})
if (!hasDeno) console.warn('send-auth-email-function: skipped (no `deno` on the PATH).')

type Stubs = Awaited<ReturnType<typeof startStubs>>
type Served = Awaited<ReturnType<typeof startFunction>>

async function run(modes: { resend: string; brevo: string }, send: (url: string) => Promise<{ status: number; body: string }>) {
  const stubs: Stubs = await startStubs(modes)
  const served: Served = await startFunction({ port: 0, urls: stubs.urls })
  try {
    return { answer: await send(served.url), received: stubs.received }
  } finally {
    served.stop()
    stubs.stop()
  }
}

describe.skipIf(!hasDeno)('the function, against stubs of Resend and Brevo', () => {
  it('Resend’s daily cap: the mail goes to Brevo, with the code in it, and Supabase gets an empty 200', async () => {
    const { answer, received } = await run({ resend: 'daily', brevo: 'ok' }, (url) => post(url, signedEvent()))
    expect(answer).toEqual({ status: 200, body: '{}' })
    expect(received.map((r: { provider: string }) => r.provider)).toEqual(['resend', 'brevo'])
    expect(received[1].headers['api-key']).toBe('xkeysib-fake-local-key')
    expect(received[1].body).toMatchObject({ to: [{ email: 'nina@example.test' }], subject: 'Dein Anmelde-Code für Bookretreats' })
    expect(received[1].body.htmlContent).toContain('482913')
    expect(received[1].body.htmlContent).not.toContain('{{')
  })

  it('a working Resend is the only provider asked', async () => {
    const { answer, received } = await run({ resend: 'ok', brevo: 'ok' }, (url) => post(url, signedEvent()))
    expect(answer.status).toBe(200)
    expect(received.map((r: { provider: string }) => r.provider)).toEqual(['resend'])
    expect(received[0].headers.authorization).toBe('Bearer re_fake_local_key')
  })

  it('both refusing: a 502 with Supabase’s error body', async () => {
    const { answer } = await run({ resend: 'daily', brevo: 'down' }, (url) => post(url, signedEvent()))
    expect(answer.status).toBe(502)
    expect(JSON.parse(answer.body)).toEqual({
      error: { http_code: 502, message: 'The sign-in mail could not be sent (resend: daily_quota_exceeded; brevo: unauthorized).' },
    })
  })

  it('a wrong signature, a stale one and an event for another kind of mail send nothing', async () => {
    const stale = signedEvent({ at: Date.now() - 60 * 60 * 1000 })
    const forged = { ...signedEvent(), headers: { ...signedEvent().headers, 'webhook-signature': 'v1,AAAA' } }
    const wrongSecret = signedEvent({ secret: `v1,whsec_${Buffer.from('another-secret-another-secret-00').toString('base64')}` })
    const recovery = signedEvent({ type: 'recovery' })
    const { answer, received } = await run({ resend: 'ok', brevo: 'ok' }, async (url) => ({
      status: 0,
      body: JSON.stringify(await Promise.all([forged, stale, wrongSecret, recovery].map((event) => post(url, event)))),
    }))
    expect(JSON.parse(answer.body).map((r: { status: number }) => r.status)).toEqual([401, 401, 401, 400])
    expect(received).toEqual([])
  })
})
