// Contact sheet for the optical centring of the app icon (see app-icons.mjs): a few
// offsets of the B + bow, each shown as an Android launcher circle, an iOS rounded
// square and the Android splash (the "any" icon at 192 px on the surface and on a dark
// splash). Run from web/:
//   node ../docs/brand/icon-centering.mjs <out.png> [mix …]
// Every mix is a column; "0 + no shift" ("Heute") is always the first.
import { writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { VARIANTS } from './src/variants.mjs'
import { artwork, measureMotif, opticalOffset } from './src/motif.mjs'

const require = createRequire(new URL('../../web/package.json', import.meta.url))
const { chromium } = require('@playwright/test')

const [outFile, ...mixes] = process.argv.slice(2)
const master = VARIANTS.find((v) => v.slug === '4a-monogramm-papier').icon()
const ANY_SCALE = 1.14
const uri = (svg) => `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1100, height: 1000 }, deviceScaleFactor: 2 })
await page.setContent('<canvas></canvas>')

async function png(svg, n) {
  const data = await page.evaluate(async ({ src, n }) => {
    const img = new Image()
    img.src = src
    await img.decode()
    const c = document.createElement('canvas')
    c.width = c.height = n
    c.getContext('2d').drawImage(img, 0, 0, n, n)
    return c.toDataURL('image/png')
  }, { src: uri(svg), n })
  return data
}

const m = await measureMotif(page, master)
const candidates = [
  { label: 'A · Heute', offset: { dx: 0, dy: 0 } },
  ...mixes.map((mix, i) => ({ label: `${'BCD'[i]} · Mix ${mix}`, offset: opticalOffset(m, Number(mix)) })),
]
const cols = []
for (const c of candidates) {
  const art = artwork(master, c.offset, ANY_SCALE)
  cols.push({
    ...c,
    launcher: await png(art.maskable, 512),
    ios: await png(art.opaque, 360),
    any: await png(art.any, 384), // shown at 192 css px, 2× for the sheet
  })
}

const html = `<!doctype html><meta charset="utf-8"><style>
body{margin:0;padding:24px;background:#fff;font:13px/1.4 ui-monospace,Menlo,monospace;color:#262A3A}
.grid{display:grid;grid-template-columns:110px repeat(${cols.length},1fr);gap:18px 24px;align-items:center}
h4{margin:0;font-weight:600;text-align:center}.row{font-size:11px;color:#6b7185}
.cell{display:flex;justify-content:center}
.circle{width:160px;height:160px;border-radius:50%;overflow:hidden;background:#ccd}
.sq{width:160px;height:160px;border-radius:22.37%;overflow:hidden}
.circle img,.sq img{width:100%;height:100%;display:block}
.splash{width:260px;height:300px;display:flex;align-items:center;justify-content:center;border-radius:14px}
.splash img{width:192px;height:192px}
</style><div class="grid">
<div></div>${cols.map((c) => `<h4>${c.label}<br><span class="row">Versatz ${c.offset.dx} / ${c.offset.dy}</span></h4>`).join('')}
<div class="row">Android Launcher (Kreis)</div>${cols.map((c) => `<div class="cell"><div class="circle"><img src="${c.launcher}"></div></div>`).join('')}
<div class="row">iOS Home-Bildschirm</div>${cols.map((c) => `<div class="cell"><div class="sq"><img src="${c.ios}"></div></div>`).join('')}
<div class="row">Android Splash hell (#f7f9fc)</div>${cols.map((c) => `<div class="cell"><div class="splash" style="background:#f7f9fc"><img src="${c.any}"></div></div>`).join('')}
<div class="row">Android Splash dunkel (#1e2232)</div>${cols.map((c) => `<div class="cell"><div class="splash" style="background:#1e2232"><img src="${c.any}"></div></div>`).join('')}
</div>`
await page.setContent(html)
await page.waitForLoadState('load')
writeFileSync(outFile, await page.screenshot({ fullPage: true }))
console.log(`wrote ${outFile}`, candidates.map((c) => `${c.label} ${JSON.stringify(c.offset)}`).join(' | '))
await browser.close()
