// Design round r4 (throwaway): screenshots of the mock pages, 390×844 @3x, Papier and Blau.
import { chromium as engine } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const BASE = process.env.BASE ?? 'http://127.0.0.1:3109'
const OUT = process.env.OUT ?? `${process.env.HOME}/orca/specs/trappist/shots/fabkho-r4-profile-mocks`
const ONLY = process.env.ONLY
mkdirSync(OUT, { recursive: true })

const shots = [
  { name: 'a-oben', path: '/mock/bearbeiten-a' },
  { name: 'a-ganz', path: '/mock/bearbeiten-a', full: true },
  { name: 'a-buecher', path: '/mock/bearbeiten-a', scrollTo: '#buecher' },
  {
    name: 'a-links-chip',
    path: '/mock/bearbeiten-a',
    scrollTo: '#links',
    act: async (page) => {
      await page.getByTestId('mock.link.tiktok').focus()
    },
  },
  { name: 'b-oben', path: '/mock/bearbeiten-b' },
  { name: 'b-ganz', path: '/mock/bearbeiten-b', full: true },
  { name: 'b-ueber-offen', path: '/mock/bearbeiten-b?open=ueber', scrollTo: '[data-testid="mock.card.ueber"]', offset: 70 },
  {
    name: 'b-links-chip',
    path: '/mock/bearbeiten-b?open=links',
    scrollTo: '[data-testid="mock.card.links"]',
    offset: 70,
    act: async (page) => {
      await page.getByTestId('mock.link.tiktok').focus()
    },
  },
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
      await page.evaluate(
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
