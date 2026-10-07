// Renders the design sketches (docs/design-sketches/*.html: static HTML in the app's own tokens and
// fonts) to PNGs next to them, once per theme: <name>.png (Papier) and <name>-blau.png.
//   cd web && node scripts/design-sketches.mjs [name …]
// The tokens come from app/assets/css/tokens.generated.css: its Tailwind `@theme` block is read as
// `:root` (a browser skips the unknown at-rule), written to docs/design-sketches/_tokens.css.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { webkit } from '@playwright/test'

const here = dirname(fileURLToPath(import.meta.url))
const dir = join(here, '../../docs/design-sketches')
const tokens = readFileSync(join(here, '../app/assets/css/tokens.generated.css'), 'utf8')
  .replace('@theme static {', ':root {')
  .split('\n')
  .filter((line) => !/:\s*initial;/.test(line))
  .join('\n')
writeFileSync(join(dir, '_tokens.css'), tokens)

const wanted = process.argv.slice(2)
const files = readdirSync(dir).filter(
  (f) => f.endsWith('.html') && !f.startsWith('_') && (!wanted.length || wanted.includes(f.replace('.html', ''))),
)
const browser = await webkit.launch()
for (const file of files) {
  for (const theme of ['papier', 'blau']) {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 2 })
    await page.goto(`${pathToFileURL(join(dir, file)).href}?theme=${theme}`)
    await page.evaluate(() => document.fonts.ready)
    await page.waitForLoadState('networkidle')
    const out = join(dir, file.replace('.html', theme === 'papier' ? '.png' : `-${theme}.png`))
    await page.screenshot({ path: out, fullPage: true })
    await page.close()
    console.log(out)
  }
}
await browser.close()
