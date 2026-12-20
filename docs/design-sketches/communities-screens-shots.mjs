//   cd web && node scripts/design-sketches.mjs communities-screens
//   node ../docs/design-sketches/communities-screens-shots.mjs <outDir> [<copyDir>]
import { copyFileSync, mkdirSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { webkit } from '../../web/node_modules/@playwright/test/index.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const [out, copy] = process.argv.slice(2)
if (!out) throw new Error('usage: node communities-screens-shots.mjs <outDir> [<copyDir>]')
mkdirSync(out, { recursive: true })
if (copy) mkdirSync(copy, { recursive: true })

const phones = ['c1-discovery', 'c2-preview', 'c3-info-member', 'c4-community-chat', 'c5-create']
const url = pathToFileURL(join(here, 'communities-screens.html'))
const browser = await webkit.launch()
try {
  for (const theme of ['papier', 'blau']) {
    const page = await browser.newPage({ viewport: { width: 2150, height: 1000 } })
    url.searchParams.set('theme', theme)
    await page.goto(url.href)
    await page.evaluate(() => document.fonts.ready)
    await page.waitForLoadState('networkidle')

    const sheet = join(out, `kontaktbogen-${theme}.png`)
    await page.screenshot({ path: sheet, fullPage: true })
    const written = [sheet]
    // Pin captures to integer coordinates. A fractional contact-sheet offset can
    // make WebKit round a locator screenshot up to 845 px.
    await page.addStyleTag({ content: `
      .phone { position: fixed; top: 0; left: 0; visibility: hidden; border-radius: 0; box-shadow: none; }
      .phone.capture { visibility: visible; }
    ` })
    for (const id of phones) {
      const phone = page.locator(`#${id}`)
      await phone.evaluate(el => el.classList.add('capture'))
      const box = await phone.boundingBox()
      if (box?.width !== 390 || box?.height !== 844) throw new Error(`${id} is not 390 × 844`)
      const file = join(out, `${id}-${theme}.png`)
      await phone.screenshot({ path: file })
      await phone.evaluate(el => el.classList.remove('capture'))
      written.push(file)
    }
    for (const file of written) {
      if (copy) copyFileSync(file, join(copy, basename(file)))
      console.log(file)
    }
    await page.close()
  }
} finally {
  await browser.close()
}
