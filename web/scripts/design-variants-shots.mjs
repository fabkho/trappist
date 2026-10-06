// The comparison shots of the design variants (docs/design-variants/README.md):
// the same real screens, signed in as the seed's accounts, once per variant,
// then one sheet per screen and one overall sheet with the variants side by side.
//
//   cd web
//   source /tmp/design-env.sh   # NUXT_PUBLIC_SUPABASE_URL / _ANON_KEY from `supabase status`
//   NUXT_IGNORE_LOCK=1 pnpm dev --port 4430 &
//   node scripts/design-variants-shots.mjs                 # every variant, every screen
//   THEMES=heute,libellus SCREENS=inbox,chat node scripts/design-variants-shots.mjs
//
// BASE_URL (default http://localhost:4430) is a running dev server: the variants exist
// only there. OUT (default ../docs/design-variants) gets `<theme>/<screen>.png`,
// `compare-<screen>.png` and `compare.png`. Sign-ins are made once with the mailed code
// and kept in /tmp/design-variants-<account>.json, so a rerun mails nothing.
// It writes nothing to the database: the chat's photo and GIF are added to the page's
// answers in flight (they never exist on the stack).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'
import { devices, webkit } from '@playwright/test'

const here = dirname(fileURLToPath(import.meta.url))
const BASE = process.env.BASE_URL ?? 'http://localhost:4430'
const OUT = resolve(process.env.OUT ?? join(here, '../../docs/design-variants'))
const MAIL = process.env.MAILPIT_URL ?? 'http://127.0.0.1:54324'
const DB = process.env.SUPABASE_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
const VARIANTS = ['heute', 'feiner', 'briefpapier', 'libellus']
const LABELS = { heute: 'Heute', feiner: 'Feiner', briefpapier: 'Briefpapier', libellus: 'Libellus' }
// A column is a look, optionally with a layout: `heute`, `libellus`, `heute+b` (layout B).
const THEMES = process.env.THEMES ? process.env.THEMES.split(',') : VARIANTS
const dirOf = (column) => column.replace('+', '-')
const labelOf = (column) => {
  const [theme, layout] = column.split('+')
  return `${LABELS[theme] ?? theme}${layout ? ` · Layout ${layout.toUpperCase()}` : ''}`
}

async function sql(text, params = []) {
  const db = new pg.Client({ connectionString: DB })
  await db.connect()
  try {
    return (await db.query(text, params)).rows
  } finally {
    await db.end()
  }
}

const idOf = async (email) => (await sql('select id from auth.users where email = $1', [email]))[0].id
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

async function mailbox(email) {
  const response = await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)
  return (await response.json()).messages ?? []
}

/** The screens, in the order the sheets show them. `as` is the account that sees it. */
async function screens() {
  const anna = await idOf('anna@trappist.local')
  const [chat] = await sql(
    `select v.id from conversations v
       join auth.users a on a.id = v.member_a join auth.users b on b.id = v.member_b
      where v.kind = 'connection' and a.email in ('dev@trappist.local','anna@trappist.local')
        and b.email in ('dev@trappist.local','anna@trappist.local')`,
  )
  return [
    { key: 'anmelden', label: 'Anmelden', as: null, path: '/sign-in' },
    { key: 'karte', label: 'Karte', as: 'dev', path: '/karte', wait: 'map' },
    { key: 'sheet', label: 'Profil-Sheet', as: 'dev', path: `/karte?mitglied=${anna}`, wait: 'sheet' },
    { key: 'inbox', label: 'Inbox', as: 'dev', path: '/inbox' },
    { key: 'chat', label: 'Chat', as: 'dev', path: `/inbox/${chat.id}`, wait: 'chat' },
    { key: 'profil', label: 'Mein Profil', as: 'dev', path: '/profil' },
    { key: 'mehr', label: 'Mehr über dich', as: 'dev', path: '/profil/bearbeiten/more' },
    { key: 'genre', label: 'Wochenenden & Genre', as: 'dev', path: '/profil/bearbeiten/weekends-genre' },
    { key: 'bearbeiten', label: 'Profil bearbeiten', as: 'dev', path: '/profil/bearbeiten' },
    { key: 'einstellungen', label: 'Einstellungen', as: 'dev', path: '/profil/einstellungen' },
    { key: 'orga', label: 'Orga', as: 'nina', path: '/orga' },
    { key: 'wochenenden', label: 'Orga · Wochenenden', as: 'nina', path: '/orga/wochenenden' },
    { key: 'mitglieder', label: 'Orga · Mitglieder', as: 'nina', path: '/orga/mitglieder' },
  ]
}

const HIDE = `#nuxt-devtools-container, #design-variant-picker { display: none !important; }`

async function newContext(browser, account) {
  const state = account ? `/tmp/design-variants-${account}.json` : undefined
  const context = await browser.newContext({
    ...devices['iPhone 13'],
    deviceScaleFactor: 2,
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    storageState: state && existsSync(state) ? state : undefined,
  })
  await context.addInitScript((css) => {
    addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style')
      style.textContent = css
      document.head.append(style)
    })
  }, HIDE)
  return context
}

/** Signs the account in through the screens once, then keeps the session for every later run. */
async function signedIn(browser, account) {
  const email = `${account}@trappist.local`
  let context = await newContext(browser, account)
  const page = await context.newPage()
  await page.goto(`${BASE}/inbox`)
  await page.waitForLoadState('networkidle')
  if (!/\/(sign-in|verify)/.test(page.url())) return { context, page }
  const before = (await mailbox(email)).length
  await page.getByTestId('signIn.email').fill(email)
  await page.getByTestId('signIn.submit').click()
  await page.waitForURL(/\/verify$/)
  for (let i = 0; i < 50 && (await mailbox(email)).length === before; i++) await sleep(200)
  const [latest] = await mailbox(email)
  const body = await (await fetch(`${MAIL}/api/v1/message/${latest.ID}`)).json()
  await page.getByTestId('verify.code').fill(body.Text.match(/\b(\d{6})\b/)[1])
  await page.waitForURL((url) => !/\/(verify|sign-in|sign-up)$/.test(url.pathname))
  await page.waitForLoadState('networkidle')
  await context.storageState({ path: `/tmp/design-variants-${account}.json` })
  return { context, page }
}

/** A photo and a GIF in the chat, added to the page's answer: nothing is written to the stack. */
async function withChatMedia(page, devId) {
  const photo = readFileSync(join(here, 'design-variants-photo.jpg'))
  await page.route('**/rest/v1/rpc/conversation_messages*', async (route) => {
    const response = await route.fetch()
    const rows = await response.json()
    if (!Array.isArray(rows) || !rows.length) return route.fulfill({ response })
    const last = rows.reduce((a, b) => (a.created_at > b.created_at ? a : b))
    const other = rows.find((row) => row.sender_id && row.sender_id !== devId)?.sender_id ?? null
    const at = (minutes) => new Date(new Date(last.created_at).getTime() + minutes * 60_000).toISOString()
    const media = (id, sender, kind, minutes, width, height) => ({
      ...last,
      id,
      client_id: id,
      sender_id: sender,
      kind: 'media',
      body: '',
      created_at: at(minutes),
      read_at: at(minutes),
      media_kind: kind,
      media_path: `${last.conversation_id}/${id}.jpg`,
      media_width: width,
      media_height: height,
    })
    rows.push(
      media('00000000-0000-4000-8000-00000000d001', other, 'image', 1, 1200, 900),
      { ...last, id: '00000000-0000-4000-8000-00000000d002', client_id: null, sender_id: devId, kind: 'text', body: 'Wie schön! Genau so stelle ich mir das Wochenende vor.', created_at: at(2), read_at: at(2), media_kind: null, media_path: null },
      media('00000000-0000-4000-8000-00000000d003', devId, 'gif', 3, 480, 360),
    )
    return route.fulfill({ response, json: rows })
  })
  await page.route('**/storage/v1/object/sign/**', async (route) => {
    const request = route.request()
    if (request.method() === 'POST') {
      const { paths } = request.postDataJSON()
      return route.fulfill({
        json: paths.map((path) => ({ path, signedURL: `/object/sign/chat-media/${path}?token=shot`, error: null })),
      })
    }
    return route.fulfill({ body: photo, contentType: 'image/jpeg' })
  })
}

async function settle(page, wait) {
  await page.waitForLoadState('networkidle').catch(() => {})
  if (wait === 'map') {
    await page.getByTestId('karte.canvas').locator('canvas').waitFor({ timeout: 20_000 })
    await page.waitForTimeout(2500)
  } else if (wait === 'sheet') {
    // A tap on the grabber takes the sheet to its large detent: the tiles, not only the head.
    await page.getByTestId('member.grabber').click({ timeout: 10_000 })
    await page.waitForTimeout(1500)
  } else if (wait === 'chat') {
    await page.getByTestId('chat.mediaImage').first().waitFor({ timeout: 10_000 }).catch(() => {})
    await page.waitForTimeout(1200)
  } else {
    await page.waitForTimeout(900)
  }
}

async function shoot() {
  const browser = await webkit.launch()
  const list = (await screens()).filter((s) => !process.env.SCREENS || process.env.SCREENS.split(',').includes(s.key))
  const devId = await idOf('dev@trappist.local')
  const sessions = {}
  for (const account of new Set(list.map((s) => s.as))) {
    sessions[account] = account ? await signedIn(browser, account) : { context: await newContext(browser, null) }
    if (!sessions[account].page) sessions[account].page = await sessions[account].context.newPage()
    if (account === 'dev') await withChatMedia(sessions[account].page, devId)
  }
  for (const theme of THEMES) {
    mkdirSync(join(OUT, dirOf(theme)), { recursive: true })
    for (const screen of list) {
      const { page } = sessions[screen.as]
      const url = new URL(screen.path, BASE)
      const [look, layout] = theme.split('+')
      url.searchParams.set('theme', look)
      url.searchParams.set('layout', layout ?? 'heute')
      // A fresh document per shot: the map and the sheet start from their first frame.
      await page.goto('about:blank')
      await page.goto(url.toString())
      await settle(page, screen.wait)
      await page.screenshot({ path: join(OUT, dirOf(theme), `${screen.key}.png`) })
      console.log(`${theme}/${screen.key}`)
    }
  }
  await browser.close()
  return list
}

/** The sheets: one per screen (the variants in a row) and one with everything. */
async function compose(list) {
  const browser = await webkit.launch()
  const page = await browser.newPage({ deviceScaleFactor: 1 })
  const img = (theme, screen) =>
    `<img src="data:image/png;base64,${readFileSync(join(OUT, dirOf(theme), `${screen}.png`)).toString('base64')}">`
  const css = `
    body { margin: 0; padding: 32px; background: #ECEAE6; font: 500 15px/1.3 ui-sans-serif, system-ui, sans-serif; color: #222; }
    table { border-collapse: separate; border-spacing: 20px 14px; }
    th { font-size: 18px; text-align: left; padding: 0 0 4px; }
    td.row { font-size: 14px; color: #555; writing-mode: vertical-rl; transform: rotate(180deg); text-align: center; }
    img { width: 390px; display: block; border-radius: 22px; box-shadow: 0 1px 2px rgb(0 0 0 / .12), 0 8px 24px rgb(0 0 0 / .10); }`
  const head = `<tr><td></td>${THEMES.map((t) => `<th>${labelOf(t)}</th>`).join('')}</tr>`
  const row = (s) => `<tr><td class="row">${s.label}</td>${THEMES.map((t) => `<td>${img(t, s.key)}</td>`).join('')}</tr>`
  const render = async (rows, path, bare = false) => {
    await page.setContent(`<style>${css}</style><table>${bare ? '' : head}${rows}</table>`)
    const box = await page.locator('table').boundingBox()
    await page.setViewportSize({ width: Math.ceil(box.width + 64), height: Math.ceil(box.height + 64) })
    await page.screenshot({ path, fullPage: true })
    console.log(path)
  }
  const name = process.env.COMPARE ?? 'compare'
  for (const s of list) await render(row(s), join(OUT, `${name}-${s.key}.png`))
  if (!process.env.SCREENS) {
    // TRANSPOSE=1: one row per column (look/layout), the screens side by side: easier to read
    // for two or three columns over many screens.
    const sheet = process.env.TRANSPOSE
      ? `<tr><td></td>${list.map((s) => `<th>${s.label}</th>`).join('')}</tr>` +
        THEMES.map((t) => `<tr><td class="row">${labelOf(t)}</td>${list.map((s) => `<td>${img(t, s.key)}</td>`).join('')}</tr>`).join('')
      : list.map(row).join('')
    await render(sheet, join(OUT, `${name}.png`), !!process.env.TRANSPOSE)
  }
  await browser.close()
}

// NO_SHOOT=1 only composes the sheets again from the shots already taken.
const taken = process.env.NO_SHOOT
  ? (await screens()).filter((s) => !process.env.SCREENS || process.env.SCREENS.split(',').includes(s.key))
  : await shoot()
await compose(taken)
