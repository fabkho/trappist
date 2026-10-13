// Renders feed.html: the whole sheet (kontaktbogen-<theme>.png) and one 390 × 844 PNG per phone
// (<id>-<name>-<theme>.png, @3x, square corners) in Papier and Blau.
//   cd web && node scripts/design-sketches.mjs feed   # writes _tokens.css first (and the sheet)
//   node ../docs/design-sketches/feed-shots.mjs <outDir> [<copyDir>]
import { copyFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { webkit } from '../../web/node_modules/@playwright/test/index.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const [out, copy] = process.argv.slice(2)
if (!out) throw new Error('usage: node feed-shots.mjs <outDir> [<copyDir>]')
mkdirSync(out, { recursive: true })
if (copy) mkdirSync(copy, { recursive: true })

const PHONES = {
  a1: 'feed-karten',
  a2: 'feed-umfrage-buch',
  b1: 'feed-kompakt',
  c1: 'umfrage-wer-hat-was-gewaehlt',
  d1: 'beitrag-kommentare',
  e1: 'verfassen-sheet',
  e2: 'verfassen-seite-umfrage',
  g1: 'menue-orga',
  f1: 'einstellungen-benachrichtigungen',
}
const browser = await webkit.launch()
for (const theme of ['papier', 'blau']) {
  const page = await browser.newPage({ viewport: { width: 2100, height: 1000 }, deviceScaleFactor: 3 })
  await page.goto(`${pathToFileURL(join(here, 'feed.html')).href}?theme=${theme}`)
  await page.evaluate(() => document.fonts.ready)
  await page.waitForLoadState('networkidle')
  const written = []
  const sheet = join(out, `kontaktbogen-${theme}.png`)
  await page.screenshot({ path: sheet, fullPage: true, scale: 'css' })
  written.push(sheet)
  await page.addStyleTag({ content: '.phone{border-radius:0!important;box-shadow:none!important}' })
  for (const [id, name] of Object.entries(PHONES)) {
    const file = join(out, `${id}-${name}-${theme}.png`)
    await page.locator(`#${id}`).screenshot({ path: file })
    written.push(file)
  }
  for (const file of written) {
    if (copy) copyFileSync(file, join(copy, file.split('/').pop()))
    console.log(file)
  }
  await page.close()
}
await browser.close()
