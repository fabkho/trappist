// Builds the logo variants and the comparison sheet. Run from web/:
//   node ../docs/brand/build.mjs
//
// 1. writes every variant's SVG masters (src/variants.mjs → variants/<slug>/)
//    and copies the chosen icon and wordmark to bookretreats-*.svg
// 2. renders compare.html to compare.png (the whole sheet, 1×, so the small
//    sizes are at their real pixel size)
// 3. copies the sheet to /tmp/logo-shots/ and renders compare.html?mock=<slug>
//    to /tmp/logo-shots/<slug>-mockup.png (2×), one home-screen set per variant
//    (review only: the mockups are not committed)
// 4. writes /tmp/logo-shots/bookretreats-logos.html, compare.html with the
//    SVGs and fonts inlined: one self-contained file to share (Orca artifact)
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { VARIANTS } from './src/variants.mjs'

// Playwright lives in web/node_modules, not next to this script.
const require = createRequire(new URL('../../web/package.json', import.meta.url))
const { chromium } = require('@playwright/test')

const here = (p) => fileURLToPath(new URL(p, import.meta.url))
const SHOTS = '/tmp/logo-shots'

for (const v of VARIANTS) {
  mkdirSync(here(`./variants/${v.slug}/`), { recursive: true })
  writeFileSync(here(`./variants/${v.slug}/icon.svg`), v.icon())
  if (v.lockup) writeFileSync(here(`./variants/${v.slug}/lockup.svg`), v.lockup())
}
// The decision (README.md): 4a is the app icon, 4's lockup the wordmark.
copyFileSync(here('./variants/4a-monogramm-papier/icon.svg'), here('./bookretreats-icon.svg'))
copyFileSync(here('./variants/4-monogramm/lockup.svg'), here('./bookretreats-wordmark.svg'))
console.log(`wrote ${VARIANTS.length} variants`)

mkdirSync(SHOTS, { recursive: true })
const html = new URL('./compare.html', import.meta.url)
const browser = await chromium.launch()

async function shoot(url, out, scale) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, deviceScaleFactor: scale })
  await page.goto(url)
  await page.evaluate(() => document.fonts.ready)
  await page.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0))
  await page.locator('#sheet').screenshot({ path: out })
  await page.close()
  console.log(`wrote ${out}`)
}

await shoot(html.href, here('./compare.png'), 1)
copyFileSync(here('./compare.png'), `${SHOTS}/compare.png`)
// the monogram family (4 and its variations 4a–4c) on one sheet
await shoot(`${html.href}?only=4`, `${SHOTS}/compare-monogramm.png`, 1)
for (const v of VARIANTS) {
  await shoot(`${html.href}?mock=${v.slug}`, `${SHOTS}/${v.slug}-mockup.png`, 2)
}
await browser.close()

// The self-contained copy: fonts as data URIs, every SVG in window.INLINE.
const dataUri = (type, buf) => `data:${type};base64,${Buffer.from(buf).toString('base64')}`
const inline = {}
for (const v of VARIANTS) {
  inline[`${v.slug}/icon`] = dataUri('image/svg+xml', v.icon())
  if (v.lockup) inline[`${v.slug}/lockup`] = dataUri('image/svg+xml', v.lockup())
}
const standalone = readFileSync(html, 'utf8')
  .replace(/url\('(\.\.\/\.\.\/web\/node_modules\/[^']+\.woff2)'\)/g, (_, rel) =>
    `url('${dataUri('font/woff2', readFileSync(new URL(rel, html)))}')`)
  .replace('<script>', `<script>window.INLINE = ${JSON.stringify(inline)}</script>\n<script>`)
writeFileSync(`${SHOTS}/bookretreats-logos.html`, standalone)
console.log(`wrote ${SHOTS}/bookretreats-logos.html`)
