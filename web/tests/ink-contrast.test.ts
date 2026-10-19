import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * `inkFaint` (meta lines, eyebrows, inactive tabs) reads as text in both themes, so it must reach WCAG 2.2 AA
 * (4.5:1, normal-size text) on every surface it sits on. Read from the token source, not the generated CSS, so
 * the test says what the tokens are. Plain maths, no library: the WCAG relative-luminance formula.
 * Owner decision 2026-10-20 (the @nuxt/a11y `color-contrast` findings on PR #299).
 */
type Rgb = [number, number, number]

const tokens = JSON.parse(readFileSync(fileURLToPath(new URL('../../design/tokens.json', import.meta.url)), 'utf8'))
const value = (name: string, theme: 'papier' | 'blau'): string => tokens.color[name].$value[theme]

const hex = (h: string): Rgb => {
  const n = parseInt(h.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
/** `rgb(r g b / a)` or `#rrggbb` → [r, g, b, a]. */
const parse = (v: string): [Rgb, number] => {
  if (v.startsWith('#')) return [hex(v), 1]
  const m = /^rgb\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*(?:\/\s*([\d.]+))?\s*\)$/.exec(v)
  if (!m) throw new Error(`unsupported colour ${v}`)
  return [[Number(m[1]), Number(m[2]), Number(m[3])], m[4] === undefined ? 1 : Number(m[4])]
}
/** Source-over: a translucent colour laid on an opaque background. */
const over = ([fg, a]: [Rgb, number], bg: Rgb): Rgb =>
  fg.map((c, i) => a * c + (1 - a) * bg[i!]!) as Rgb

const luminance = (c: Rgb): number => {
  const [r, g, b] = c.map((v) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }) as Rgb
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const ratio = (a: Rgb, b: Rgb): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

/** The surfaces inkFaint sits on, per theme: the page (and the chat thread, which sits on it), the cards and
 * sheets, and the quiet fill tints (grouped rows; pressed rows and placeholders) laid on the page. */
const surfacesOf = (theme: 'papier' | 'blau') => {
  const page = parse(value('surface', theme))[0]
  const raised = parse(value('surfaceRaised', theme))[0]
  const sheet = parse(value('surfaceSheet', theme))[0]
  const fill = over(parse(value('fill', theme)), page)
  const fillStrong = over(parse(value('fillStrong', theme)), page)
  return { page, raised, sheet, fill, fillStrong }
}

describe('inkFaint contrast (WCAG 2.2 AA, 4.5:1 for normal-size text)', () => {
  for (const theme of ['papier', 'blau'] as const) {
    it(`${theme}: reaches 4.5:1 on every surface it sits on`, () => {
      const ink = parse(value('inkFaint', theme))
      for (const [name, bg] of Object.entries(surfacesOf(theme))) {
        // A translucent ink composites over the surface first: the colour the eye sees is the effective one.
        const effective = over(ink, bg)
        expect(ratio(effective, bg), `${theme} inkFaint on ${name}`).toBeGreaterThanOrEqual(4.5)
      }
    })

    it(`${theme}: inkMuted reaches 4.5:1 and stays a clear step above inkFaint on every surface`, () => {
      // The hierarchy ink > inkMuted > inkFaint: muted must be ≥4.5:1 too, and its contrast must exceed faint's by
      // at least 1.0 on each surface, so the two steps still read apart.
      for (const [name, bg] of Object.entries(surfacesOf(theme))) {
        const muted = ratio(over(parse(value('inkMuted', theme)), bg), bg)
        const faint = ratio(over(parse(value('inkFaint', theme)), bg), bg)
        expect(muted, `${theme} inkMuted on ${name}`).toBeGreaterThanOrEqual(4.5)
        expect(muted - faint, `${theme} muted minus faint on ${name}`).toBeGreaterThanOrEqual(1)
      }
    })
  }
})
