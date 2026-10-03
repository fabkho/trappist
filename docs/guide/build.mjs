// Renders docs/guide/anleitung.html to anleitung.pdf — the one file Nina sends
// to a new member, with the invite code and the QR (#29).
//
// Run it from `web/`, because that is where @playwright/test lives:
//
//   cd web && node ../docs/guide/build.mjs
//
// The page size is the HTML's own (`@page { size: 100mm 178mm }`,
// `preferCSSPageSize`): a phone-shaped sheet rather than A4, because the guide is
// read on a phone in WhatsApp, where the viewer fits a page to the screen width.
//
// Any `.placeholder` whose `data-shot` file has meanwhile arrived in img/ is
// replaced by that picture, so the owner only drops her phone screenshots in and
// runs this again (docs/guide/README.md).

import { createRequire } from 'node:module'
import { access } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

// Resolved from where the script was started (`web/`), not from docs/guide/, which has
// no node_modules of its own. Hence "run it from web/".
const { chromium } = createRequire(join(process.cwd(), 'build.mjs'))('@playwright/test')

const here = dirname(fileURLToPath(import.meta.url))
const html = join(here, 'anleitung.html')
const pdf = join(here, 'anleitung.pdf')

const exists = async (path) => {
  try {
    await access(path)
    return true
  } catch {
    return false
  }
}

const browser = await chromium.launch()
const page = await browser.newPage()
await page.goto(pathToFileURL(html).href, { waitUntil: 'load' })

// Which of the placeholders can be filled in by now?
const wanted = await page.$$eval('.placeholder[data-shot]', (nodes) =>
  nodes.map((node) => node.dataset.shot),
)
const arrived = []
for (const shot of wanted) if (await exists(resolve(here, shot))) arrived.push(shot)

if (arrived.length) {
  await page.$$eval(
    '.placeholder[data-shot]',
    (nodes, ready) => {
      for (const node of nodes) {
        if (!ready.includes(node.dataset.shot)) continue
        const figure = document.createElement('figure')
        const img = document.createElement('img')
        img.src = node.dataset.shot
        img.alt = node.querySelector('.what')?.textContent?.trim() ?? ''
        const caption = document.createElement('figcaption')
        caption.textContent = img.alt
        figure.append(img, caption)
        node.replaceWith(figure)
      }
    },
    arrived,
  )
}

// Fonts and pictures have to be in before the sheet is printed.
await page.evaluate(() => document.fonts.ready)
await page.waitForFunction(() =>
  [...document.images].every((image) => image.complete && image.naturalWidth > 0),
)

await page.pdf({
  path: pdf,
  printBackground: true,
  preferCSSPageSize: true,
  tagged: true,
})

await browser.close()

const missing = wanted.filter((shot) => !arrived.includes(shot))
console.log(`docs/guide/anleitung.pdf written (${wanted.length - missing.length}/${wanted.length} phone screenshots in).`)
for (const shot of missing) console.log(`  still a placeholder: ${shot}`)
