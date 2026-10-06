// The logo/app-icon variants, drawn as code so the masters stay consistent:
// every icon is a 1024 × 1024 full-bleed square (iOS rounds the corners
// itself), and every motif sits inside the central 80 % circle (Android's
// maskable safe zone: centre 512/512, radius 409.6). Text is outlined from
// src/text-paths.json, so no SVG here depends on a font.
import { readFileSync } from 'node:fs'

const TEXT = JSON.parse(readFileSync(new URL('./text-paths.json', import.meta.url), 'utf8'))

export const C = {
  accent: '#3E5081',
  accentSoft: '#DCE6F2',
  surface: '#F7F9FC',
  white: '#FFFFFF',
  ink: '#262A3A',
  outline: '#B6BDCE',
  surfaceLow: '#F0F3F9',
  rose: '#E7BDB1', // avatar5, the app's warm note (DESIGN.md §2: "faces")
}

// ---------------------------------------------------------------- helpers

const svg = (w, h, body, title) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
  `<title>${title}</title>\n${body}\n</svg>\n`

const icon = (ground, body, title) =>
  svg(1024, 1024, `<rect width="1024" height="1024" fill="${ground}"/>\n${body}`, title)

// The flyer's bow (BowMark.vue, viewBox 40 × 28), knot centre at 20/14.8.
const BOW = {
  loopL: 'M18 13.2C14.6 8.4 8.4 5.2 4.8 7.6 1.4 9.9 2.6 15 6.8 16.6c3.8 1.4 8.6.4 11.6-1.2Z',
  loopR: 'M22 13.2C25.4 8.4 31.6 5.2 35.2 7.6c3.4 2.3 2.2 7.4-2 9-3.8 1.4-8.6.4-11.6-1.2Z',
  tailL: 'M19 17c-.8 3.6-2.8 6.8-6 9.8 2-.4 3.6-1.2 4.8-2.6 1.2-2.2 1.9-4.6 2.2-7Z',
  tailR: 'M21 17c.8 3.6 2.8 6.8 6 9.8-2-.4-3.6-1.2-4.8-2.6-1.2-2.2-1.9-4.6-2.2-7Z',
}

// A heavier redraw of the same bow for icon sizes: fuller drop-shaped loops,
// a knot with a waist, broader tails with a notched end. Same 40 × 28 grid.
const BOLD = {
  loopL: 'M18.2 12.6C14.8 7.2 8.6 3.6 4.6 6.2 0.6 8.8 1.6 15.4 6.6 17.2c4.2 1.5 8.8.3 11.8-1.5Z',
  loopR: 'M21.8 12.6C25.2 7.2 31.4 3.6 35.4 6.2c4 2.6 3 9.2-2 11-4.2 1.5-8.8.3-11.8-1.5Z',
  tailL: 'M18.6 16.4c-.9 3.8-3 7.2-6.4 10.2l2.9-.2 1.3 1.6c1.9-1.8 3.4-4.4 4.1-7.8Z',
  tailR: 'M21.4 16.4c.9 3.8 3 7.2 6.4 10.2l-2.9-.2-1.3 1.6c-1.9-1.8-3.4-4.4-4.1-7.8Z',
  knot: 'M17.2 12.4c1.8-.7 3.8-.7 5.6 0 .5 1.7.5 3.5 0 5.2-1.8.7-3.8.7-5.6 0-.5-1.7-.5-3.5 0-5.2Z',
  foldL: 'M17.2 14c-3.2-1.8-6.6-2.6-9.6-2.2',
  foldR: 'M22.8 14c3.2-1.8 6.6-2.6 9.6-2.2',
}

/** A bow centred on its knot at (cx, cy), `w` px wide. */
function bow({ cx, cy, w, fill, cut, cutW = 1.1, line, lineW = 0.9, bold = true, rotate = 0 }) {
  const s = w / 36
  const P = bold ? BOLD : BOW
  const st = (c, wd) => (c ? ` stroke="${c}" stroke-width="${wd}" stroke-linejoin="round" stroke-linecap="round"` : '')
  const parts = [P.tailL, P.tailR, P.loopL, P.loopR]
    .map((d) => `<path d="${d}" fill="${fill}"${st(cut, cutW)}/>`)
    .join('')
  const knot = bold
    ? `<path d="${P.knot}" fill="${fill}"${st(cut, cutW)}/>`
    : `<circle cx="20" cy="14.8" r="2.6" fill="${fill}"${st(cut, cutW)}/>`
  const folds = bold && line
    ? `<path d="${P.foldL} M${P.foldR.slice(1)}" fill="none"${st(line, lineW)}/>`
    : ''
  return `<g transform="translate(${cx} ${cy}) rotate(${rotate}) scale(${s}) translate(-20 -14.8)">${parts}${folds}${knot}</g>`
}

/** Outlined text from text-paths.json; (x, y) is the left ink edge on the baseline. */
function text(key, { x, y, size, fill, extra = '' }) {
  const t = TEXT[key]
  const k = size / 1000
  return `<path transform="translate(${x - t.left * k} ${y}) scale(${k})" fill="${fill}"${extra} d="${t.d}"/>`
}
const textWidth = (key, size) => ((TEXT[key].right - TEXT[key].left) * size) / 1000

// --------------------------------------------------------------- variants

// 1 · The bow alone, refined.
const schleife = {
  slug: '1-schleife',
  name: 'Die Schleife',
  icon: () =>
    icon(C.accent, bow({ cx: 512, cy: 478, w: 740, fill: C.accentSoft, cut: C.accent, cutW: 0.7, line: C.accent, lineW: 0.75 }), 'Bookretreats · Die Schleife'),
  lockup: () => {
    const tw = textWidth('wordmark', 180)
    const W = Math.round(tw + 160)
    return svg(W, 540,
      bow({ cx: W / 2, cy: 120, w: 230, fill: C.accentSoft, cut: C.accent, cutW: 1.1, line: C.accent, lineW: 1.1 }) +
      text('wordmark', { x: (W - tw) / 2, y: 390, size: 180, fill: C.ink }) +
      text('tagline', { x: (W - textWidth('tagline', 30)) / 2, y: 480, size: 30, fill: C.accent }),
      'Bookretreats · Die Schleife, Wortmarke')
  },
}

// 2 · A book, wrapped like a present.
const buchSchleife = (() => {
  const x = 312, y = 270, w = 400, h = 500 // the cover
  const body =
    `<g transform="rotate(-6 512 520)">` +
    // page block, peeking out right and bottom, with a few page edges
    `<rect x="${x + 30}" y="${y + 26}" width="${w}" height="${h}" rx="24" fill="${C.white}" stroke="${C.accent}" stroke-width="8"/>` +
    `<path d="M${x + w + 10} ${y + 64}V${y + h - 6} M${x + w + 22} ${y + 70}V${y + h + 4} M${x + 64} ${y + h + 10}H${x + w + 4} M${x + 70} ${y + h + 22}H${x + w + 16}" stroke="${C.outline}" stroke-width="5" stroke-linecap="round"/>` +
    // cover with a spine band
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="24" fill="${C.accent}"/>` +
    `<rect x="${x + 40}" y="${y}" width="12" height="${h}" fill="#33446F"/>` +
    // ribbon crossing under the bow
    `<rect x="${x + w / 2 - 24}" y="${y}" width="48" height="${h}" fill="${C.accentSoft}"/>` +
    `<rect x="${x}" y="${y + 186}" width="${w}" height="48" fill="${C.accentSoft}"/>` +
    bow({ cx: x + w / 2, cy: y + 206, w: 380, fill: C.white, cut: C.accent, cutW: 1.0, line: C.accent, lineW: 0.8 }) +
    `</g>`
  return {
    slug: '2-buch-mit-schleife',
    name: 'Buch mit Schleife',
    icon: () => icon(C.accentSoft, body, 'Bookretreats · Buch mit Schleife'),
  }
})()

// 3 · A map pin with an open book in its head.
const pinPath = (cx, cy, r, tipY) => {
  // circle head of radius r at (cx, cy), tangents running into the tip
  const d = tipY - cy
  const a = Math.asin(r / d) // half-angle at the tip
  const tx = r * Math.cos(a), ty = r * Math.sin(a)
  return `M${cx} ${tipY}L${cx - tx} ${cy + ty}A${r} ${r} 0 1 1 ${cx + tx} ${cy + ty}Z`
}
const openBook = (cx, cy, w, h, fill) => {
  // two pages meeting at a spine; top edges sag towards it, bottoms curve too
  const hw = w / 2, g = w * 0.035
  const page = (sx) => {
    const o = cx + sx * g, e = cx + sx * hw
    return `M${o} ${cy - h / 2 + h * 0.1}C${o + sx * hw * 0.3} ${cy - h / 2 - h * 0.06} ${e - sx * hw * 0.3} ${cy - h / 2 - h * 0.08} ${e} ${cy - h / 2}` +
      `V${cy + h / 2 - h * 0.08}C${e - sx * hw * 0.3} ${cy + h / 2 - h * 0.14} ${o + sx * hw * 0.3} ${cy + h / 2 - h * 0.1} ${o} ${cy + h / 2 + h * 0.04}Z`
  }
  return `<path d="${page(-1)}${page(1)}" fill="${fill}"/>`
}
const bookPin = (() => {
  const body = (s = 1, ox = 0, oy = 0) =>
    `<g transform="translate(${ox} ${oy}) scale(${s})">` +
    `<ellipse cx="512" cy="852" rx="120" ry="30" fill="${C.accentSoft}"/>` +
    `<path d="${pinPath(512, 430, 262, 850)}" fill="${C.accent}"/>` +
    openBook(512, 436, 330, 214, C.white) +
    `<path d="M512 352V556" stroke="${C.accent}" stroke-width="12" stroke-linecap="round"/>` +
    `</g>`
  return {
    slug: '3-buch-pin',
    name: 'Buch-Pin',
    icon: () => icon(C.surface, body(), 'Bookretreats · Buch-Pin'),
    lockup: () => {
      const tw = textWidth('wordmark', 190)
      const W = 300 + tw + 60
      return svg(Math.round(W), 400,
        `<g transform="translate(-65 -20) scale(0.42)">` +
        `<ellipse cx="512" cy="852" rx="120" ry="30" fill="${C.accentSoft}"/>` +
        `<path d="${pinPath(512, 430, 262, 850)}" fill="${C.accent}"/>` +
        openBook(512, 436, 330, 214, C.white) +
        `<path d="M512 352V556" stroke="${C.accent}" stroke-width="12" stroke-linecap="round"/></g>` +
        text('wordmark', { x: 300, y: 250, size: 190, fill: C.ink }) +
        text('tagline', { x: 306, y: 346, size: 25.5, fill: C.accent }),
        'Bookretreats · Buch-Pin, Wortmarke')
    },
  }
})()

// 4 · Monogram: Lora italic B with the bow on its top left corner, worn like
// a hair bow. In the B's own units (1000 / em, baseline 0) that corner is at
// x ≈ 110, y ≈ −700.
const BOW_AT = { x: 118, y: -690 }
/** The B with its hair bow, centred together on the icon. */
function hairBowB({ ground, letter, bowFill, bowInk, title, glyph = 'B700', size = 680, bw = 320 }) {
  const t = TEXT[glyph]
  const k = size / 1000
  // centre B + bow together: the bow reaches bw/2 left of its knot and ~0.3 bw above it
  const left = Math.min(t.left, BOW_AT.x - bw / 2 / k)
  const top = Math.min(t.top, BOW_AT.y - (0.3 * bw) / k)
  const gx = 512 - ((t.right - left) * k) / 2
  const gy = 512 - ((t.bottom - top) * k) / 2
  const x = gx + (t.left - left) * k // left ink edge of the B
  const y = gy - top * k // baseline
  return icon(ground,
    text(glyph, { x, y, size, fill: letter }) +
    bow({ cx: x + (BOW_AT.x - t.left) * k, cy: y + BOW_AT.y * k, w: bw, fill: bowFill, cut: bowInk, cutW: 1.0, line: bowInk, lineW: 0.8, rotate: -24 }),
    `Bookretreats · ${title}`)
}

const monogramm = {
  slug: '4-monogramm',
  name: 'Monogramm B',
  icon: () => hairBowB({ ground: C.accent, letter: C.white, bowFill: C.accentSoft, bowInk: C.accent, title: 'Monogramm B' }),
  lockup: () => {
    // Drawn on a 200 px type size, then cropped to the ink with a small margin
    // (the bow reaches up and left of the B), so it drops into a page as is.
    const size = 200
    const t = TEXT.wordmark
    const k = size / 1000
    // ink box measured in a browser (getBBox): x 44…1193, y 93…370
    const crop = { x: 36, y: 85 }
    const W = 1193 + 8 - crop.x
    const H = 293
    return svg(W, H,
      `<g transform="translate(${-crop.x} ${-crop.y})">` +
      text('wordmark', { x: 80, y: 280, size, fill: C.ink }) +
      bow({ cx: 80 + (BOW_AT.x - t.left) * k, cy: 280 + (BOW_AT.y - 40) * k, w: 92, fill: C.accentSoft, cut: C.ink, cutW: 1.4, line: C.ink, lineW: 1.3, rotate: -24 }) +
      text('tagline', { x: 84, y: 370, size: 26, fill: C.accent }) +
      `</g>`,
      'Bookretreats with Nina')
  },
}

// 4a, 4d–4f · Variations of the monogram, same B, same bow.

// 4a · On paper: navy B on the app's surface, the bow drawn like the flyer's
// (pale fill, navy line). The sign-in screen, as an icon.
const monogrammPapier = {
  slug: '4a-monogramm-papier',
  name: 'Monogramm B · Papier',
  icon: () => hairBowB({ ground: C.surface, letter: C.accent, bowFill: C.accentSoft, bowInk: C.accent, title: 'Monogramm B, Papier' }),
}

// 4d · Pale periwinkle: between 4 and 4a. Navy B on accent-soft, the bow
// white with a navy line, so the tile still has a colour of its own.
const monogrammHellblau = {
  slug: '4d-monogramm-hellblau',
  name: 'Monogramm B · Hellblau',
  icon: () => hairBowB({ ground: C.accentSoft, letter: C.accent, bowFill: C.white, bowInk: C.accent, title: 'Monogramm B, Hellblau' }),
}

// 4e · Finer: 4a with the B in Lora 500, the wordmark's own weight, instead of
// 700: more elegant, a little less punch at small sizes.
const monogrammFein = {
  slug: '4e-monogramm-fein',
  name: 'Monogramm B · Fein',
  icon: () => hairBowB({ ground: C.surface, letter: C.accent, bowFill: C.accentSoft, bowInk: C.accent, glyph: 'B500', title: 'Monogramm B, Fein' }),
}

// 4f · One colour: 4a with a solid navy bow, cut out of the B by paper-coloured
// lines. A mark that works as a stamp, an embossing or a single-colour print.
const monogrammEinfarbig = {
  slug: '4f-monogramm-einfarbig',
  name: 'Monogramm B · Einfarbig',
  icon: () => hairBowB({ ground: C.surface, letter: C.accent, bowFill: C.accent, bowInk: C.surface, title: 'Monogramm B, Einfarbig' }),
}

// 5 · Tea and a book: the retreat afternoon.
const teestunde = (() => {
  const body =
    // the book the cup stands on
    `<rect x="262" y="636" width="500" height="92" rx="20" fill="${C.accent}"/>` +
    `<rect x="286" y="652" width="456" height="60" rx="10" fill="${C.white}"/>` +
    `<path d="M310 672H738 M310 692H738" stroke="${C.outline}" stroke-width="6" stroke-linecap="round"/>` +
    `<rect x="262" y="700" width="500" height="28" rx="12" fill="${C.accent}"/>` +
    // cup and handle
    `<path d="M664 476c62 0 84 30 84 58 0 38-36 66-104 72" fill="none" stroke="${C.accent}" stroke-width="36" stroke-linecap="round"/>` +
    `<path d="M352 448H672C672 540 640 612 560 636H464C384 612 352 540 352 448Z" fill="${C.accent}"/>` +
    `<path d="M352 448H672" stroke="${C.accent}" stroke-width="24" stroke-linecap="round"/>` +
    // steam
    `<path d="M454 384c-34-36 34-62 0-104s30-60 18-96 M570 384c-34-36 34-62 0-104s30-60 18-96" fill="none" stroke="${C.white}" stroke-width="30" stroke-linecap="round"/>`
  return {
    slug: '5-teestunde',
    name: 'Teestunde',
    icon: () => icon(C.rose, body, 'Bookretreats · Teestunde'),
  }
})()

// 6 · Wildcard: the invitation, sealed.
const siegel = (() => {
  const sealPath = (cx, cy, r) => {
    let d = ''
    const n = 72
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2
      const rr = r * (1 + 0.035 * Math.sin(a * 9) + 0.02 * Math.sin(a * 5 + 1) + 0.015 * Math.cos(a * 13))
      d += `${i ? 'L' : 'M'}${(cx + rr * Math.cos(a)).toFixed(1)} ${(cy + rr * Math.sin(a)).toFixed(1)}`
    }
    return d + 'Z'
  }
  const ex = 182, ey = 287, ew = 660, eh = 450
  const sy = ey + 262 // the flap's point, where the seal sits
  const body =
    `<rect x="${ex}" y="${ey}" width="${ew}" height="${eh}" rx="30" fill="${C.white}"/>` +
    // bottom folds
    `<path d="M${ex + 14} ${ey + eh - 12}L${ex + ew / 2} ${sy} ${ex + ew - 14} ${ey + eh - 12}" fill="none" stroke="${C.outline}" stroke-width="10" stroke-linejoin="round"/>` +
    // the flap
    `<path d="M${ex + 6} ${ey + 22}Q${ex} ${ey} ${ex + 30} ${ey}H${ex + ew - 30}Q${ex + ew} ${ey} ${ex + ew - 6} ${ey + 22}L${ex + ew / 2 + 32} ${sy - 18}Q${ex + ew / 2} ${sy + 8} ${ex + ew / 2 - 32} ${sy - 18}Z" fill="${C.surfaceLow}" stroke="${C.outline}" stroke-width="10" stroke-linejoin="round"/>` +
    // the seal
    `<path d="${sealPath(512, sy, 142)}" fill="${C.accent}"/>` +
    `<circle cx="512" cy="${sy}" r="106" fill="none" stroke="#5B6C9C" stroke-width="8"/>` +
    bow({ cx: 512, cy: sy - 6, w: 168, fill: C.accentSoft, cut: C.accent, cutW: 1.4 })
  return {
    slug: '6-siegel',
    name: 'Das Siegel',
    icon: () => icon(C.accentSoft, body, 'Bookretreats · Das Siegel'),
  }
})()

export const VARIANTS = [
  schleife, buchSchleife, bookPin,
  monogramm, monogrammPapier, monogrammHellblau, monogrammFein, monogrammEinfarbig,
  teestunde, siegel,
]
