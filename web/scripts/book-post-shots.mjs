// Renders the book-post prototype (/dev/book-post, r10-feed-book phase 1) at 390 × 844 in Papier and Blau:
// per idea the card in the feed, the creation flow and what a tap does. A script, not a test.
// Run: node scripts/book-post-shots.mjs <outDir> [baseUrl]  (the dev server on the worker's port, `nuxt dev`)
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { devices, webkit } from '@playwright/test'

const out = process.argv[2] || '/tmp/book-post-shots'
const base = process.argv[3] || 'http://localhost:3164'
mkdirSync(out, { recursive: true })

const SHOTS = [
  // [file, query]
  ['1-lese-gerade-feed', 'v=reading&view=feed'],
  ['1-lese-gerade-erstellen', 'v=reading&view=create'],
  ['1-lese-gerade-tippen', 'v=reading&view=tap'],
  ['1b-beendet-erstellen', 'v=reading&view=create&status=finished'],
  ['1b-beendet-tippen', 'v=reading&view=tap&status=finished'],
  ['2-lesekreis-feed', 'v=buddy&view=feed'],
  ['2-lesekreis-erstellen', 'v=buddy&view=create'],
  ['2-lesekreis-tippen', 'v=buddy&view=tap'],
  ['2b-lesekreis-buch', 'v=buddy&view=tap&status=book'],
  ['3-stelle-feed', 'v=quote&view=feed'],
  ['3-stelle-erstellen', 'v=quote&view=create'],
  ['3-stelle-tippen', 'v=quote&view=tap'],
  ['0-alle-feed', 'v=all&view=feed'],
]

const browser = await webkit.launch()
for (const theme of ['papier', 'blau']) {
  const context = await browser.newContext({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'de-DE', timezoneId: 'Europe/Berlin' })
  await context.addInitScript((t) => window.localStorage.setItem('bookretreats.theme', t), theme)
  for (const [name, query] of SHOTS) {
    const page = await context.newPage()
    await page.goto(`${base}/dev/book-post?${query}&theme=${theme}`)
    await page.getByTestId('dev.bookPost').waitFor()
    await page.addStyleTag({ content: '#nuxt-devtools-anchor, #nuxt-devtools-container, [id^=nuxt-devtools]{display:none !important}' })
    await page.evaluate(() => document.fonts.ready)
    await page.waitForLoadState('networkidle').catch(() => {})
    await page.waitForTimeout(1200)
    await page.screenshot({ path: join(out, `${name}-${theme}.png`), fullPage: name.startsWith('0-') })
    await page.close()
  }
  await context.close()
}
await browser.close()
console.log('done', out)
