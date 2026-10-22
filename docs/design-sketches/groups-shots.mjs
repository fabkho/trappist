// Renders groups.html: the whole sheet (kontaktbogen-<theme>.png) and one 390 × 844 PNG per phone
// (<id>-<name>-<theme>.png, @3x, square corners) in Papier and Blau.
//   cd web && node scripts/design-sketches.mjs groups   # writes _tokens.css first (and the sheet)
//   node ../docs/design-sketches/groups-shots.mjs <outDir> [<copyDir>]
import { copyFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { webkit } from '../../web/node_modules/@playwright/test/index.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const [out, copy] = process.argv.slice(2)
if (!out) throw new Error('usage: node groups-shots.mjs <outDir> [<copyDir>]')
mkdirSync(out, { recursive: true })
if (copy) mkdirSync(copy, { recursive: true })

const PHONES = {
  g1: 'friends-gespraeche-mit-gruppen',
  g2: 'gruppenchat-buddy-read',
  g3: 'gruppeninfo-admin',
  g4: 'neue-gruppe-wer-ist-dabei',
  g5: 'neue-gruppe-name-und-bild',
  g6: 'feed-aufruf-nach-ich-bin-dabei',
  g7: 'lesestand-teilen',
  g8: 'feed-aufruf-vor-ich-bin-dabei',
  g9: 'feed-aufruf-der-autorin',
  g10: 'gruppenchat-buddy-read-leiste',
  g11: 'buddy-read-kapitel',
  g12: 'kapitel-faden',
  g13: 'wie-weit-bist-du',
  g14: 'kapitel-einteilen',
  g15: 'aufruf-chat-schliessen',
  g16: 'autorin-gruppenchat-erstellen',
  g17: 'mitleserin-einladung',
  g18: 'frage-beitreten',
}
const browser = await webkit.launch()
for (const theme of ['papier', 'blau']) {
  const page = await browser.newPage({ viewport: { width: 1700, height: 1000 }, deviceScaleFactor: 3 })
  await page.goto(`${pathToFileURL(join(here, 'groups.html')).href}?theme=${theme}`)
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
