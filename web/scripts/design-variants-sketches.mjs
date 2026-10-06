// Renders the layout sketches (docs/design-variants/layout-sketches/*.html, static HTML in
// today's tokens and fonts) to a PNG of the same name next to each.
//   cd web && node scripts/design-variants-sketches.mjs [name …]
import { readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { webkit } from '@playwright/test'

const dir = join(dirname(fileURLToPath(import.meta.url)), '../../docs/design-variants/layout-sketches')
const wanted = process.argv.slice(2)
const files = readdirSync(dir).filter((f) => f.endsWith('.html') && (!wanted.length || wanted.includes(f.replace('.html', ''))))
const browser = await webkit.launch()
for (const file of files) {
  const page = await browser.newPage({ viewport: { width: 1350, height: 900 }, deviceScaleFactor: 2 })
  await page.goto(pathToFileURL(join(dir, file)).href)
  await page.evaluate(() => document.fonts.ready)
  await page.waitForLoadState('networkidle')
  const out = join(dir, file.replace('.html', '.png'))
  await page.screenshot({ path: out, fullPage: true })
  await page.close()
  console.log(out)
}
await browser.close()
