// Generates the app's icons from the chosen master (4a, docs/brand/README.md)
// into web/public/, and the wordmark into web/app/assets/brand/. Run from web/:
//   node ../docs/brand/app-icons.mjs
//
//   icon-192.png, icon-512.png   manifest, purpose "any": the motif a little larger on
//                                 TRANSPARENT (Chrome builds the Android splash from the largest
//                                 "any" icon on background_color; a ground of its own would show
//                                 as a square of a slightly different colour)
//   icon-maskable-512.png         manifest, purpose "maskable": the master (opaque ground), its
//                                 motif inside the central 80 % circle (the safe zone)
//   apple-touch-icon.png          180 × 180, opaque (iOS fills transparency black and
//                                 rounds the corners itself), the "any" artwork on the ground
//   favicon.ico                   16, 32 and 48 px (PNG entries), the "any" artwork on the ground
//                                 (a navy B has no contrast on a dark tab bar without it)
//   favicon-32.png, favicon.svg   the same for browsers that take a PNG or an SVG
//   badge-96.png                  push badge: the B and its bow in white on
//                                 transparent; Android draws a badge from its alpha only
//
// Optical centring: the master centres the B and its bow by their box, but the bow hangs on
// the B's top left corner and the B's weight sits right and low, so the mark looks pushed to
// the right. Every icon shifts the motif by the same OPTICAL_MIX offset (src/motif.mjs):
// 0 = box centre on the icon's centre, 1 = alpha-weighted centroid there. Try another mix
// with `--mix=0.5`; icon-centering.mjs renders candidates side by side.
//   app/assets/brand/wordmark.svg the word "Bookretreats" of the wordmark, for the sign-in (themed)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { VARIANTS } from './src/variants.mjs'
import { artwork, measureMotif, opticalOffset, reach } from './src/motif.mjs'

const require = createRequire(new URL('../../web/package.json', import.meta.url))
const { chromium } = require('@playwright/test')

const here = (p) => fileURLToPath(new URL(p, import.meta.url))
const PUBLIC = here('../../web/public/')
const CHOSEN = '4a-monogramm-papier'

const master = VARIANTS.find((v) => v.slug === CHOSEN).icon()
// "any": everything but the ground scaled up around the centre. Still inside
// iOS's rounded square, just not inside Android's circle any more.
const ANY_SCALE = 1.14
// How far towards the ink's centroid the motif's centre is moved (see the header). 1: the
// owner's pick from the candidates (icon-centering.mjs), the centroid on the icon's centre.
const OPTICAL_MIX = Number(process.argv.find((a) => a.startsWith('--mix='))?.slice(6) ?? 1)

const uri = (svg) => `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`

const browser = await chromium.launch()
const page = await browser.newPage()
await page.setContent('<canvas></canvas>')

const offset = opticalOffset(await measureMotif(page, master), OPTICAL_MIX)
const safe = await reach(page, master, offset)
console.log(`optical mix ${OPTICAL_MIX}: shift ${offset.dx}/${offset.dy}, reach ${safe.toFixed(1)} of 409.6`)
if (safe > 409.6) throw new Error('the shifted motif leaves the maskable safe zone')
const { any, maskable, opaque } = artwork(master, offset, ANY_SCALE)
// The badge's source: black ground, the B and the bow white, the bow's lines black.
const badgeSource = maskable
  .replaceAll('#F7F9FC', '#000000') // surface → ground
  .replaceAll('#3E5081', '#FFFFFF') // accent → the B (and the bow's lines, below)
  .replaceAll('#DCE6F2', '#FFFFFF') // accent-soft → the bow
  .replace(/stroke="#FFFFFF"/g, 'stroke="#000000"')

/** Renders an SVG to a PNG of n × n px; returns the PNG bytes. */
async function png(svg, n) {
  const data = await page.evaluate(async ({ src, n }) => {
    const img = new Image()
    img.src = src
    await img.decode()
    const c = document.createElement('canvas')
    c.width = c.height = n
    const g = c.getContext('2d')
    // Drawn straight at the target size: the browser rasterises the vector there.
    g.drawImage(img, 0, 0, n, n)
    return c.toDataURL('image/png')
  }, { src: uri(svg), n })
  return Buffer.from(data.split(',')[1], 'base64')
}

/** The badge: luminance becomes alpha, the mark cropped to its ink with a little air. */
async function badge(svg, n, shift) {
  const data = await page.evaluate(async ({ src, n, shift }) => {
    const img = new Image()
    img.src = src
    await img.decode()
    const big = document.createElement('canvas')
    big.width = big.height = 1024
    const bg = big.getContext('2d')
    bg.drawImage(img, 0, 0)
    const px = bg.getImageData(0, 0, 1024, 1024)
    let x0 = 1024, y0 = 1024, x1 = 0, y1 = 0
    for (let i = 0; i < px.data.length; i += 4) {
      const a = px.data[i] // red channel = luminance here (black and white only)
      px.data[i] = px.data[i + 1] = px.data[i + 2] = 255
      px.data[i + 3] = a
      if (a > 8) {
        const p = i / 4, x = p % 1024, y = (p - x) / 1024
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y)
      }
    }
    bg.putImageData(px, 0, 0)
    const side = Math.max(x1 - x0, y1 - y0) / 0.88 // 6 % air on every side
    // The source is already shifted, so cropping around its own box would undo the shift: the
    // window sits where the unshifted box was, and the mark keeps its optical offset in it.
    const cx = (x0 + x1) / 2 - shift.dx, cy = (y0 + y1) / 2 - shift.dy
    const c = document.createElement('canvas')
    c.width = c.height = n
    const g = c.getContext('2d')
    g.imageSmoothingQuality = 'high'
    g.drawImage(big, cx - side / 2, cy - side / 2, side, side, 0, 0, n, n)
    return c.toDataURL('image/png')
  }, { src: uri(svg), n, shift })
  return Buffer.from(data.split(',')[1], 'base64')
}

/** An .ico holding PNG entries (fine for every browser since IE Vista days). */
function ico(entries) {
  const head = Buffer.alloc(6 + 16 * entries.length)
  head.writeUInt16LE(0, 0)
  head.writeUInt16LE(1, 2)
  head.writeUInt16LE(entries.length, 4)
  let offset = head.length
  entries.forEach(({ n, data }, i) => {
    const e = 6 + 16 * i
    head.writeUInt8(n >= 256 ? 0 : n, e)
    head.writeUInt8(n >= 256 ? 0 : n, e + 1)
    head.writeUInt16LE(1, e + 4) // planes
    head.writeUInt16LE(32, e + 6) // bits per pixel
    head.writeUInt32LE(data.length, e + 8)
    head.writeUInt32LE(offset, e + 12)
    offset += data.length
  })
  return Buffer.concat([head, ...entries.map((x) => x.data)])
}

const out = (name, data) => {
  writeFileSync(PUBLIC + name, data)
  console.log(`wrote web/public/${name}`)
}
out('icon-192.png', await png(any, 192))
out('icon-512.png', await png(any, 512))
out('icon-maskable-512.png', await png(maskable, 512))
out('apple-touch-icon.png', await png(opaque, 180))
out('favicon-32.png', await png(opaque, 32))
out('favicon.svg', opaque)
out('favicon.ico', ico(await Promise.all([16, 32, 48].map(async (n) => ({ n, data: await png(opaque, n) })))))
out('badge-96.png', await badge(badgeSource, 96, offset))
await browser.close()

// The in-app wordmark: the lockup without its "with Nina" line (the only path
// in accent), cropped to the word. On the sign-in the line is set as text, where
// it stays legible; inside the SVG it would be 6 px there. The sign-in draws the
// SVG inline (components/auth/AuthFrame.vue), so it wears the theme: the ink is
// `currentColor`, the bow's fill the theme's accent-soft, and it carries no size
// and no title of its own (the frame names it).
const lockup = readFileSync(here('./bookretreats-wordmark.svg'), 'utf8')
const plain = lockup
  .replace(/<path [^>]*fill="#3E5081"[^>]*\/>/, '')
  .replace(/width="(\d+)" height="293" viewBox="0 0 (\d+) 293"/, 'viewBox="0 0 $2 205" aria-hidden="true"')
  .replace(/<title>[^<]*<\/title>/, '')
  .replaceAll('fill="#DCE6F2"', 'style="fill: var(--color-accent-soft, #DCE6F2)"')
  .replaceAll('#262A3A', 'currentColor')
if (plain === lockup || /#[0-9A-F]{6}"/i.test(plain) || !plain.includes('viewBox="0 0 1165 205"')) {
  throw new Error('bookretreats-wordmark.svg changed shape: update the crop in app-icons.mjs')
}
const assets = here('../../web/app/assets/brand/')
mkdirSync(assets, { recursive: true })
writeFileSync(assets + 'wordmark.svg', plain)
console.log('wrote web/app/assets/brand/wordmark.svg')
