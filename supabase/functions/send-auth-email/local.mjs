// Runs the Send Email Hook function on this machine against stubs of Resend and Brevo, with fake secrets:
// no provider is ever called and no mail leaves (docs/plans/mail-fallback.md, "Local development").
//
//   node supabase/functions/send-auth-email/local.mjs [--resend daily|ok|paid|down] [--brevo ok|down]
//
// The Resend stub answers with the quota headers Resend really sends (`x-resend-daily-quota`,
// `x-resend-monthly-quota`, docs "Usage Limits"), so the function's own log line shows where the quota stands;
// `--resend paid` is a paying team's answer, whose missing daily number the line prints as `daily=none`.
//
// The stubs also stand in for the project's API: when Resend did not do it alone the function tells the Orga
// (`mail_trouble_report`), and the script shows that call. Nothing reaches a database.
//
// The script prints the function's own log line too (`send-auth-email: sent via resend [resend=sent daily=37
// monthly=412]`), which is where the quota numbers land.
//
// It starts the stubs, starts the function with Deno on port 3107 (PORT=… to change it), posts one
// correctly signed event (standardwebhooks, the way Supabase Auth signs it), prints the answer and what each
// stub received, and stops. `--url <function url>` posts to a function you serve yourself
// (`supabase functions serve --env-file …`, whose env then names RESEND_API_URL / BREVO_API_URL / the secret
// printed by `--print-env`). web/tests/send-auth-email-function.test.ts uses the same helpers.

import { createHmac, randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'

/** A made-up hook secret in the dashboard's form (`v1,whsec_<base64>`). Not a secret: it protects nothing. */
export const FAKE_HOOK_SECRET = `v1,whsec_${Buffer.from('local-hook-secret-0123456789abcd').toString('base64')}`

/** The event Supabase Auth posts for a sign-in code, signed as standardwebhooks says. */
export function signedEvent({ secret = FAKE_HOOK_SECRET, email = 'nina@example.test', token = '482913', type = 'magiclink', at = Date.now() } = {}) {
  const body = JSON.stringify({
    user: { id: randomUUID(), email },
    email_data: { token, token_hash: 'hash', redirect_to: '', email_action_type: type, site_url: 'https://app.bookretreats-with-nina.com', token_new: '', token_hash_new: '' },
  })
  const id = `msg_${randomUUID()}`
  const timestamp = String(Math.floor(at / 1000))
  const key = Buffer.from(secret.replace('v1,whsec_', ''), 'base64')
  const signature = createHmac('sha256', key).update(`${id}.${timestamp}.${body}`).digest('base64')
  return { body, headers: { 'content-type': 'application/json', 'webhook-id': id, 'webhook-timestamp': timestamp, 'webhook-signature': `v1,${signature}` } }
}

/** Resend's own quota, as its answers carry it (docs "Usage Limits"): a working day, a used-up day, a paying team. */
const QUOTA = {
  sending: { 'x-resend-daily-quota': '37', 'x-resend-monthly-quota': '412' },
  spent: { 'x-resend-daily-quota': '100', 'x-resend-monthly-quota': '412' },
  // A team with an active sending subscription has no daily cap, so its answer has no daily number.
  paid: { 'x-resend-monthly-quota': '412' },
}

const ANSWERS = {
  resend: {
    ok: [200, { id: 'stub-resend-id' }, QUOTA.sending],
    // Resend's documented answer when the free plan's day is over (resend.com/docs/api-reference/errors). A refusal
    // carries the same quota headers as a send that worked.
    daily: [429, { statusCode: 429, name: 'daily_quota_exceeded', message: 'You have exceeded your daily email sending quota.' }, QUOTA.spent],
    // A paying team's answer: the monthly number, no daily one (the log line then says `daily=none`).
    paid: [200, { id: 'stub-resend-id' }, QUOTA.paid],
    down: [503, { statusCode: 503, name: 'service_unavailable', message: 'API is temporarily unavailable' }],
  },
  brevo: {
    ok: [201, { messageId: '<stub-brevo-id@smtp-relay.mailin.fr>' }],
    down: [401, { code: 'unauthorized', message: 'Key not found' }],
  },
}

/**
 * One local server standing in for both providers (/resend/emails, /brevo/v3/smtp/email) and for the project's API
 * (/rest/v1/rpc/mail_trouble_report, where the function tells the Orga). Remembers what it got.
 */
export async function startStubs({ resend = 'ok', brevo = 'ok' } = {}) {
  const received = []
  const server = createServer((req, res) => {
    let raw = ''
    req.on('data', (chunk) => (raw += chunk))
    req.on('end', () => {
      if (req.url.startsWith('/rest/v1/rpc/mail_trouble_report')) {
        received.push({ provider: 'orga-report', status: 200, headers: req.headers, body: raw ? JSON.parse(raw) : null })
        res.writeHead(200, { 'content-type': 'application/json' }).end('null')
        return
      }
      const provider = req.url.startsWith('/resend') ? 'resend' : 'brevo'
      const [status, body, headers] = ANSWERS[provider][provider === 'resend' ? resend : brevo]
      received.push({ provider, status, headers: req.headers, body: raw ? JSON.parse(raw) : null })
      res.writeHead(status, { 'content-type': 'application/json', ...headers }).end(JSON.stringify(body))
    })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  return { received, urls: { resend: `${base}/resend/emails`, brevo: `${base}/brevo/v3/smtp/email`, api: base }, stop: () => server.close() }
}

/** The function under Deno on `port` (0: any free one), the providers pointed at the stubs, fake keys. */
export async function startFunction({ port, urls, secret = FAKE_HOOK_SECRET }) {
  const entry = fileURLToPath(new URL('./index.ts', import.meta.url))
  const child = spawn('deno', ['run', '--allow-net', '--allow-env', '--no-lock', entry], {
    env: {
      ...process.env,
      DENO_SERVE_ADDRESS: `tcp:127.0.0.1:${port}`,
      SEND_EMAIL_HOOK_SECRET: secret,
      RESEND_API_KEY: 're_fake_local_key',
      BREVO_API_KEY: 'xkeysib-fake-local-key',
      RESEND_API_URL: urls.resend,
      BREVO_API_URL: urls.brevo,
      // What the runtime provides: here the stub stands in for the project's API.
      SUPABASE_URL: urls.api,
      SUPABASE_SERVICE_ROLE_KEY: 'fake-local-service-role-key',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const logs = []
  child.stdout.on('data', (chunk) => logs.push(String(chunk).trim()))
  child.stderr.on('data', (chunk) => logs.push(String(chunk).trim()))
  for (let i = 0; i < 150; i++) {
    if (child.exitCode !== null) throw new Error(`the function stopped: ${logs.join('\n')}`)
    // `port` 0 lets the system pick one (tests); Deno says which.
    const listening = logs.join('\n').match(/Listening on (http:\/\/[^\s/]+\/?)/)
    if (listening) return { url: listening[1], logs, stop: () => child.kill() }
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
  child.kill()
  throw new Error(`the function did not start: ${logs.join('\n')}`)
}

/** Waits (up to `ms`) until `done()` holds: the function tells the Orga after it has answered. */
export async function until(done, ms = 3000) {
  for (let waited = 0; !done() && waited < ms; waited += 50) await new Promise((resolve) => setTimeout(resolve, 50))
}

export async function post(url, event) {
  const res = await fetch(url, { method: 'POST', headers: event.headers, body: event.body })
  return { status: res.status, body: await res.text() }
}

// ------------------------------------------------------------- the command

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (name, fallback) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : fallback)
  if (process.argv.includes('--print-env')) {
    console.log(`SEND_EMAIL_HOOK_SECRET=${FAKE_HOOK_SECRET}`)
    process.exit(0)
  }
  const stubs = await startStubs({ resend: arg('--resend', 'ok'), brevo: arg('--brevo', 'ok') })
  const served = arg('--url') ? { url: arg('--url'), logs: [], stop() {} } : await startFunction({ port: Number(process.env.PORT ?? 3107), urls: stubs.urls })
  try {
    console.log(`POST ${served.url}  (resend stub: ${arg('--resend', 'ok')}, brevo stub: ${arg('--brevo', 'ok')})`)
    const answer = await post(served.url, signedEvent())
    console.log(`→ ${answer.status} ${answer.body}`)
    // The function tells the Orga after its answer, only when Resend did not do it alone.
    if (arg('--resend', 'ok') !== 'ok') await until(() => stubs.received.some((got) => got.provider === 'orga-report'))
    for (const got of stubs.received) {
      if (got.provider === 'orga-report') {
        console.log(`  Orga told (mail_trouble_report): ${JSON.stringify(got.body)}`)
        continue
      }
      const mail = got.body
      const html = mail.html ?? mail.htmlContent
      console.log(`  ${got.provider} stub answered ${got.status}; it received: to=${JSON.stringify(mail.to)} subject=${JSON.stringify(mail.subject)} html=${html.length} bytes, code in it ${html.includes('482913')}, no placeholder ${!html.includes('{{')}`)
    }
    if (served.logs.length) console.log(served.logs.map((line) => `  function log: ${line}`).join('\n'))
    const bad = await post(served.url, { ...signedEvent(), headers: { ...signedEvent().headers, 'webhook-signature': 'v1,AAAA' } })
    console.log(`bad signature → ${bad.status} ${bad.body}`)
  } finally {
    served.stop()
    stubs.stop()
  }
}
