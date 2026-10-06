// Outlines the few pieces of text the logo variants use into SVG path data, so
// the brand SVGs carry no font dependency. Writes src/text-paths.json, which is
// committed: rebuilding the sheet does not need this step unless a text changes.
//
// Fonts: the app's own Fontsource files in web/node_modules (Lora, Poppins).
// Needs fontkit, which the app does not depend on; point FONTKIT at any copy:
//   FONTKIT=/path/to/node_modules/fontkit node ../docs/brand/src/outline-text.mjs   (from web/)
import { createRequire } from 'node:module'
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const fontkit = require(process.env.FONTKIT || 'fontkit')
const files = fileURLToPath(new URL('../../../web/node_modules/@fontsource/', import.meta.url))
const font = (fam, w, style) => fontkit.openSync(`${files}${fam}/files/${fam}-latin-${w}-${style}.woff`)

// key → [font, text, letterSpacing in em]
const TEXTS = {
  wordmark: [font('lora', 500, 'italic'), 'Bookretreats', -0.01],
  B700: [font('lora', 700, 'italic'), 'B', 0],
  B500: [font('lora', 500, 'italic'), 'B', 0],
  tagline: [font('poppins', 500, 'normal'), 'WITH NINA', 0.3],
}

const r = (n) => Math.round(n * 10) / 10
const out = {}
for (const [key, [f, text, track]] of Object.entries(TEXTS)) {
  // Everything at 1000 units per em, baseline at y = 0, y pointing down (SVG).
  const s = 1000 / f.unitsPerEm
  const run = f.layout(text)
  let x = 0
  let d = ''
  let minY = Infinity
  let maxY = -Infinity
  let minX = Infinity
  let maxX = -Infinity
  run.glyphs.forEach((g, i) => {
    const p = run.positions[i]
    const ox = x + p.xOffset * s
    const oy = -p.yOffset * s
    for (const c of g.path.commands) {
      const a = c.args
      const pt = (j) => `${r(ox + a[j] * s)} ${r(oy - a[j + 1] * s)}`
      if (c.command === 'moveTo') d += `M${pt(0)}`
      else if (c.command === 'lineTo') d += `L${pt(0)}`
      else if (c.command === 'quadraticCurveTo') d += `Q${pt(0)} ${pt(2)}`
      else if (c.command === 'bezierCurveTo') d += `C${pt(0)} ${pt(2)} ${pt(4)}`
      else if (c.command === 'closePath') d += 'Z'
    }
    const bb = g.bbox
    if (isFinite(bb.minY)) {
      minY = Math.min(minY, -bb.maxY * s)
      maxY = Math.max(maxY, -bb.minY * s)
      minX = Math.min(minX, ox + bb.minX * s)
      maxX = Math.max(maxX, ox + bb.maxX * s)
    }
    x += p.xAdvance * s + (i < run.glyphs.length - 1 ? track * 1000 : 0)
  })
  out[key] = { text, d, advance: r(x), left: r(minX), right: r(maxX), top: r(minY), bottom: r(maxY) }
}
const dest = fileURLToPath(new URL('./text-paths.json', import.meta.url))
writeFileSync(dest, JSON.stringify(out, null, 1) + '\n')
console.log(`wrote ${dest}`)
