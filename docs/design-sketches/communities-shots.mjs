// From web/: node scripts/design-sketches.mjs communities   # generates the token CSS
// Then: node ../docs/design-sketches/communities-shots.mjs <outDir>
// Writes a contact sheet and individual 390 × 844 phone PNGs for both themes.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { webkit } from '../../web/node_modules/@playwright/test/index.mjs'

const out = process.argv[2]
if (!out) throw new Error('usage: node communities-shots.mjs <outDir>')
mkdirSync(out, { recursive: true })

const browser = await webkit.launch()
try {
  for (const theme of ['papier', 'blau']) {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } })
    const url = new URL('./communities.html', import.meta.url)
    url.searchParams.set('theme', theme)
    await page.goto(url.href)
    await page.evaluate(() => document.fonts.ready)
    await page.waitForLoadState('networkidle')

    const sheet = join(out, `kontaktbogen-${theme}.png`)
    await page.screenshot({ path: sheet, fullPage: true })
    console.log(sheet)

    // Pin each phone to integer viewport coordinates so a fractional caption height
    // cannot add a pixel when WebKit rounds the screenshot bounds.
    await page.addStyleTag({ content: '.phone[data-capture] { position: fixed; inset: 0 auto auto 0; z-index: 20; border-radius: 0; box-shadow: none; }' })
    for (const phone of await page.locator('.phone[id]').all()) {
      const id = await phone.getAttribute('id')
      const file = join(out, `${id}-${theme}.png`)
      await phone.evaluate(el => el.setAttribute('data-capture', ''))
      await phone.screenshot({ path: file, scale: 'css' })
      await phone.evaluate(el => el.removeAttribute('data-capture'))
      console.log(file)
    }
    await page.close()
  }
} finally {
  await browser.close()
}
