// Design round r4 (throwaway): screenshots of the mock pages, 390×844 @3x, Papier and Blau.
import { chromium as engine } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const BASE = process.env.BASE ?? 'http://127.0.0.1:3109'
const OUT = process.env.OUT ?? `${process.env.HOME}/orca/specs/trappist/shots/fabkho-r4-profile-mocks`
const ONLY = process.env.ONLY
mkdirSync(OUT, { recursive: true })

const shots = [
  { name: 'zeilen-oben', path: '/mock/bearbeiten' },
  { name: 'zeilen-ganz', path: '/mock/bearbeiten', full: true },
  { name: 'zeilen-mitte', path: '/mock/bearbeiten', scrollTo: '[data-testid="mock.group.books"]', offset: 200 },
  { name: 'zeilen-links', path: '/mock/bearbeiten', scrollTo: '[data-testid="mock.group.links"]', offset: 380 },
  { name: 'sheet-beruf', path: '/mock/bearbeiten?sheet=job' },
  { name: 'sheet-lieblingsbuecher', path: '/mock/bearbeiten?sheet=top' },
  { name: 'sheet-genres', path: '/mock/bearbeiten?sheet=genres' },
  { name: 'sheet-tiktok-chip', path: '/mock/bearbeiten?sheet=link-tiktok', act: async (page) => { await page.getByTestId('mock.sheet.link').focus() } },
  { name: 'profil-oben', path: '/mock/profil' },
  { name: 'profil-ganz', path: '/mock/profil', full: true },
  { name: 'profil-links-alle', path: '/mock/profil?links=all', scrollTo: '[data-testid="mock.online"]', offset: 120 },
]

const browser = await engine.launch()
for (const theme of ['blau', 'papier']) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    locale: 'de-DE',
  })
  await context.addInitScript((t) => localStorage.setItem('bookretreats.theme', t), theme)
  const page = await context.newPage()
  for (const shot of shots) {
    if (ONLY && !shot.name.startsWith(ONLY)) continue
    await page.goto(BASE + shot.path, { waitUntil: 'networkidle' })
    await page.addStyleTag({ content: 'nuxt-devtools-frame, #nuxt-devtools-container, [id^=nuxt-devtools] { display: none !important }' })
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(400)
    if (shot.scrollTo) {
      await page.evaluate(
        ([sel, offset]) => {
          const el = document.querySelector(sel)
          if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - offset)
        },
        [shot.scrollTo, shot.offset ?? 150],
      )
    }
    if (shot.act) {
      await shot.act(page)
      if (shot.scrollTo) await page.evaluate(
        ([sel, offset]) => {
          const el = document.querySelector(sel)
          if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - offset)
        },
        [shot.scrollTo, shot.offset ?? 150],
      )
    }
    await page.waitForTimeout(500)
    const file = `${OUT}/${shot.name}-${theme}.png`
    await page.screenshot({ path: file, fullPage: !!shot.full })
    console.log(file)
  }
  await context.close()
}
await browser.close()
