// Dev helper: screenshots of the running dev server (BASE_URL, default :4430) as a seeded account,
// each run with a fresh session made through the local stack's admin API (keys read from
// `supabase status` at run time; no mail, no shared refresh token). Read-only: it only looks.
//   node scripts/peek.mjs <dev|nina|anon> <path> [path …]   → /tmp/peek-<path>.png
// PEEK_SCALE=2 sharp shots, PEEK_FULL=0 viewport only, PEEK_TAP=<testid> taps first,
// PEEK_EVAL=<js expression> logs its JSON result before the shot, PEEK_VIEWPORT=390x844 the window, PEEK_THEME=<papier|blau> the
// colour theme (utils/theme.ts), PEEK_OUT=<dir> where the shots go (default /tmp, `peek-` prefix).
import { execFileSync } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'
import { devices, webkit } from '@playwright/test'
const [account, ...paths] = process.argv.slice(2)
const BASE = process.env.BASE_URL ?? 'http://localhost:4430'
const env = execFileSync('supabase', ['status', '-o', 'env'], { cwd: new URL('../..', import.meta.url).pathname, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
const v = (k) => env.match(new RegExp(`^${k}="?([^"\\n]+)"?$`, 'm'))[1]
const url = v('API_URL'), anon = v('ANON_KEY'), service = v('SERVICE_ROLE_KEY')
let session = null
if (account !== 'anon') {
  const email = `${account}@trappist.local`
  const admin = createClient(url, service, { auth: { persistSession: false } })
  const { data, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email })
  if (error) throw error
  const client = createClient(url, anon, { auth: { persistSession: false } })
  const res = await client.auth.verifyOtp({ email, token: data.properties.email_otp, type: 'email' })
  if (res.error) throw res.error
  session = res.data.session
}
const b = await webkit.launch()
const [vw, vh] = (process.env.PEEK_VIEWPORT ?? '').split('x').map(Number)
const c = await b.newContext({ ...devices['iPhone 13'], ...(vw && vh ? { viewport: { width: vw, height: vh } } : {}), deviceScaleFactor: Number(process.env.PEEK_SCALE ?? 1), locale: 'de-DE', timezoneId: 'Europe/Berlin' })
const key = `sb-${new URL(url).hostname.split('.')[0]}-auth-token`
await c.addInitScript(([k, s, t]) => {
  if (s && !localStorage.getItem(k)) localStorage.setItem(k, s)
  if (t) localStorage.setItem('bookretreats.theme', t)
  addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = '#nuxt-devtools-container{display:none!important}'; document.head.append(st) })
}, [key, session ? JSON.stringify(session) : null, process.env.PEEK_THEME ?? null])
const p = await c.newPage()
p.on('pageerror', (e) => console.log('PAGEERROR', e.message))
p.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 300)) })
for (const path of paths) {
  await p.goto(BASE + path); await p.waitForLoadState('networkidle').catch(() => {}); await p.waitForTimeout(2500)
  if (process.env.PEEK_TAP) { await p.getByTestId(process.env.PEEK_TAP).first().click().catch((e) => console.log('TAP', e.message)); await p.waitForTimeout(1500) }
  const f = (process.env.PEEK_OUT ?? '/tmp') + '/peek-' + (process.env.PEEK_THEME ? process.env.PEEK_THEME + '-' : '') + path.replace(/[^a-z0-9]+/gi, '_') + '.png'
  if (process.env.PEEK_EVAL) console.log(JSON.stringify(await p.evaluate(process.env.PEEK_EVAL), null, 1)); await p.screenshot({ path: f, fullPage: process.env.PEEK_FULL !== '0' }); console.log(f)
}
await b.close()
