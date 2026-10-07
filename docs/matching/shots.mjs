// Screenshots of the matching prototypes (the phone only) into /tmp/matching-shots/.
// Playwright comes from the web app's dev dependencies:
//
//   NODE_PATH=../../web/node_modules node docs/matching/shots.mjs [filter]
//
// (or point NODE_PATH at any checkout's web/node_modules). Each entry is a page plus its
// query (viewer, display mode, an open sheet) and an optional click before the shot.

import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const load = (name) => { try { return require(name) } catch { return null } }
const { chromium } = load('playwright') ?? load('@playwright/test')
const dir = fileURLToPath(new URL('./prototypes/', import.meta.url))
const out = '/tmp/matching-shots'
mkdirSync(out, { recursive: true })

export const SHOTS = [
  ['a1-tab-leserinnen', 'a-tab-leserinnen.html', ''],
  ['a2-tab-leserinnen-sheet', 'a-tab-leserinnen.html', 'open=top'],
  ['a3-tab-leserinnen-prozent', 'a-tab-leserinnen.html', 'zahl=prozent'],
  ['b1-inbox-freundinnen', 'b-inbox-freundinnen.html', ''],
  ['b2-inbox-freundinnen-unten', 'b-inbox-freundinnen.html', '', { scroll: 700 }],
  ['b3-inbox-segmente', 'b-inbox-freundinnen.html', 'layout=segmente&seg=entdecken'],
  ['c1-karte-alle', 'c-karte.html', 'chip=alle'],
  ['c2-karte-passt', 'c-karte.html', 'chip=passt'],
  ['c3-karte-sheet', 'c-karte.html', 'chip=passt&open=top'],
  ['d1-sheet-kachel', 'd-sheet.html', 'fit=tile&open=top'],
  ['d2-sheet-zeile', 'd-sheet.html', 'fit=line&open=top'],
  ['d3-sheet-markiert', 'd-sheet.html', 'fit=marks&open=top', { sheetScroll: 120 }],
  ['e1-lies-mal-mit-push', 'e-lies-mal-mit.html', 'push=1'],
  ['e2-lies-mal-mit-inbox', 'e-lies-mal-mit.html', ''],
  ['f1-lesezirkel', 'f-lesezirkel.html', ''],
  ['f2-lesezirkel-detail', 'f-lesezirkel.html', 'zirkel=0'],
  ['g1-friends', 'g-friends.html', ''],
  ['g2-friends-unten', 'g-friends.html', '', { scroll: 760 }],
  ['g3-friends-push', 'g-friends.html', 'push=1'],
  ['g4-friends-sheet', 'g-friends.html', 'open=top'],
  ['x1-sparse-viewer', 'a-tab-leserinnen.html', 'me=sparse'],
]

const only = process.argv[2]
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1000, height: 940 }, deviceScaleFactor: 2 })
for (const [name, file, query, opts = {}] of SHOTS) {
  if (only && !name.startsWith(only)) continue
  let qs = query
  if (qs.includes('open=top') || qs.includes('me=sparse')) {
    // Resolve "top" (her best) and "sparse" (a member with only the required fields) in the page.
    await page.goto(`file://${dir}${file}?embed=1`)
    const ids = await page.evaluate(() => ({ top: P.others()[0].m.id, sparse: P.M.members.find((m) => m.tier === 'minimal' && m.weekends.length).id }))
    qs = qs.replace('open=top', `open=${ids.top}`).replace('me=sparse', `me=${ids.sparse}`)
  }
  await page.goto(`file://${dir}${file}?embed=1${qs ? `&${qs}` : ''}`)
  await page.waitForTimeout(500)
  if (opts.scroll) await page.evaluate((y) => (document.querySelector('.screen').scrollTop = y), opts.scroll)
  if (opts.sheetScroll) await page.evaluate((y) => (document.querySelector('.sheet .content').scrollTop = y), opts.sheetScroll)
  await page.waitForTimeout(150)
  await page.locator('.phone').screenshot({ path: `${out}/${name}.png` })
  console.log(`${out}/${name}.png`)
}
await browser.close()
