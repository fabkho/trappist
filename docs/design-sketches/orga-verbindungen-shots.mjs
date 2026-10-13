// Renders orga-verbindungen.html: the whole sheet (kontaktbogen-<theme>.png) and one 390 × 844 PNG per phone
// (<id>-<name>-<theme>.png, @3x, square corners) in Papier and Blau.
//   cd web && node scripts/design-sketches.mjs orga-verbindungen   # writes _tokens.css first (and the sheet)
//   node ../docs/design-sketches/orga-verbindungen-shots.mjs <outDir> [<copyDir>]
import { copyFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { webkit } from '../../web/node_modules/@playwright/test/index.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const [out, copy] = process.argv.slice(2)
if (!out) throw new Error('usage: node orga-verbindungen-shots.mjs <outDir> [<copyDir>]')
mkdirSync(out, { recursive: true })
if (copy) mkdirSync(copy, { recursive: true })

const PHONES = {
  a1: 'a-mitglieder-zaehler',
  a2: 'a-ohne-verbindung',
  a3: 'a-mitglied-verbunden-mit',
  b1: 'b-uebersicht',
  b2: 'b-paare-liste',
  b3: 'b-paar-sheet',
  c1: 'c-netz',
  c2: 'c-netz-angetippt',
}
const browser = await webkit.launch()
for (const theme of ['papier', 'blau']) {
  const page = await browser.newPage({ viewport: { width: 1800, height: 1000 }, deviceScaleFactor: 3 })
  await page.goto(`${pathToFileURL(join(here, 'orga-verbindungen.html')).href}?theme=${theme}`)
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
