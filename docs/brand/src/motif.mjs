// The app icon's motif (the B and its bow) apart from its ground, measured and
// shifted so it reads centred. Used by app-icons.mjs and icon-centering.mjs.
//
// The master centres the B and the bow by their box, but the bow hangs on the B's
// top left corner while the B's weight (the bowls) sits right and low, so the mark
// looks pushed to the right. `opticalOffset` moves the mark so a point between the
// ink's box centre (mix 0) and its alpha-weighted centroid (mix 1) lands on the
// icon's centre.

const uri = (svg) => `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`

/** Splits a master (a 1024 × 1024 SVG whose first <rect> is the ground) into its parts. */
export function splitMaster(master) {
  const rect = master.match(/<rect[^>]*\/>/)[0]
  const start = master.indexOf(rect)
  const groundEnd = start + rect.length
  return {
    head: master.slice(0, start), // <svg …><title>…</title>
    ground: rect,
    motif: master.slice(groundEnd, master.lastIndexOf('</svg>')),
  }
}

/** The motif alone, on transparent (for measuring and for the "any" artwork). */
export const transparent = (master) => {
  const { head, motif } = splitMaster(master)
  return `${head}${motif}</svg>\n`
}

/** Ink box and alpha centroid of the motif, measured in a browser at 1024 px. */
export async function measureMotif(page, master) {
  return page.evaluate(async (src) => {
    const img = new Image()
    img.src = src
    await img.decode()
    const c = document.createElement('canvas')
    c.width = c.height = 1024
    const g = c.getContext('2d')
    g.drawImage(img, 0, 0)
    const d = g.getImageData(0, 0, 1024, 1024).data
    let x0 = 1024, y0 = 1024, x1 = 0, y1 = 0, sa = 0, sx = 0, sy = 0
    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3]
      if (!a) continue
      const p = i / 4, x = p % 1024, y = (p - x) / 1024
      if (a > 8) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
      sa += a; sx += a * x; sy += a * y
    }
    return { box: { x0, y0, x1, y1 }, centroid: { x: sx / sa, y: sy / sa } }
  }, uri(transparent(master)))
}

/** Offset (in master units) that puts the point `mix` of the way from box centre to centroid on 512/512. */
export function opticalOffset({ box, centroid }, mix) {
  const bx = (box.x0 + box.x1) / 2, by = (box.y0 + box.y1) / 2
  return {
    dx: Math.round((512 - (bx + mix * (centroid.x - bx))) * 10) / 10,
    dy: Math.round((512 - (by + mix * (centroid.y - by))) * 10) / 10,
  }
}

/** Distance from 512/512 of the ink point farthest out, after the offset (the maskable safe zone is 409.6). */
export async function reach(page, master, { dx, dy }) {
  return page.evaluate(async ({ src, dx, dy }) => {
    const img = new Image()
    img.src = src
    await img.decode()
    const c = document.createElement('canvas')
    c.width = c.height = 1024
    const g = c.getContext('2d')
    g.drawImage(img, dx, dy)
    const d = g.getImageData(0, 0, 1024, 1024).data
    let r = 0
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 8) continue
      const p = i / 4, x = p % 1024, y = (p - x) / 1024
      r = Math.max(r, Math.hypot(x - 512, y - 512))
    }
    return r
  }, { src: uri(transparent(master)), dx, dy })
}

const shifted = (motif, { dx, dy }) => (dx || dy ? `<g transform="translate(${dx} ${dy})">${motif}</g>` : motif)

/**
 * Every artwork the icons are rendered from, the motif shifted by `offset`:
 *   any       the motif a little larger (scale ANY_SCALE around the centre), on transparent
 *   maskable  the master: ground, motif inside the safe zone
 *   opaque    the "any" artwork on the ground (apple-touch-icon, favicons)
 *   badge     master recoloured for the push badge (black ground, white motif)
 */
export function artwork(master, offset, ANY_SCALE) {
  const { head, ground, motif } = splitMaster(master)
  const moved = shifted(motif, offset)
  const big = `<g transform="translate(512 512) scale(${ANY_SCALE}) translate(-512 -512)">${moved}</g>`
  return {
    any: `${head}${big}</svg>\n`,
    maskable: `${head}${ground}${moved}</svg>\n`,
    opaque: `${head}${ground}${big}</svg>\n`,
  }
}
