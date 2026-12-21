// Renders book-of-the-month.html: one labelled phone per PNG (the A/B/C label over a 390 × 844 phone, @2x, square
// corners), Papier and Blau, into docs/plans/book-of-the-month/.
//   cd web && node scripts/design-sketches.mjs book-of-the-month   # writes _tokens.css first (and the contact sheet)
//   node ../docs/design-sketches/book-of-the-month-shots.mjs
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { webkit } from '../../web/node_modules/@playwright/test/index.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const out = join(here, '../plans/book-of-the-month')
mkdirSync(out, { recursive: true })

const SHOTS = ['prompt-a', 'prompt-b', 'prompt-c', 'composer-a', 'composer-b1', 'composer-b2', 'post-a', 'post-b', 'post-c', 'month-list']
const browser = await webkit.launch()
for (const theme of ['papier', 'blau']) {
  const page = await browser.newPage({ viewport: { width: 1700, height: 1000 }, deviceScaleFactor: 2 })
  await page.goto(`${pathToFileURL(join(here, 'book-of-the-month.html')).href}?theme=${theme}`)
  await page.evaluate(() => document.fonts.ready)
  await page.waitForLoadState('networkidle')
  await page.addStyleTag({ content: '.phone{border-radius:0!important;box-shadow:none!important} .shot{background:#fff}' })
  for (const id of SHOTS) {
    const file = join(out, `${id}-${theme}.png`)
    await page.locator(`#${id}`).screenshot({ path: file })
    console.log(file)
  }
  await page.close()
}
await browser.close()
