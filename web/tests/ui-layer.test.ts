import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { CLOTH_COUNT, clothOf, formatAuthors, glowOf, isBlankCover, NEUTRAL_GLOW } from '../layers/ui/utils/cloth'

/**
 * The UI layer's contract (layers/ui/README.md): it imports nothing from the
 * app and reads design tokens only through the variables the app's generated
 * theme defines; the decorations are the theme's. Plus the cover helpers.
 * No stack needed.
 */

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))
const read = (path: string) => readFileSync(path, 'utf8')

/** Every source file of the layer. */
function layerFiles(dir = here('../layers/ui')): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return layerFiles(path)
    return /\.(vue|ts|css)$/.test(name) ? [path] : []
  })
}

/** Variables the layer sets itself (component styles, the safe-area frame) rather than reads from the tokens. */
const OWN = new Set([
  '--safe-area-top',
  '--safe-area-bottom',
  '--safe-area-left',
  '--safe-area-right',
  '--bar-top',
  '--float-bottom',
  '--wave',
  '--pool-a',
  '--pool-b',
  '--glow-a',
  '--sheet-lift',
  '--sheet-room',
  '--dialog-lift',
  '--dialog-room',
  '--keyboard-inset',
  '--viewport-pan',
  '--index',
  '--count',
])

describe('the layer', () => {
  const files = layerFiles()

  it('imports nothing from the app', () => {
    for (const file of files) {
      const source = read(file)
      expect(source, file).not.toMatch(/from ['"](~|@|~~)\//)
      expect(source, file).not.toMatch(/useI18n|stores\//)
    }
  })

  it('reads only variables the app supplies (tokens.generated.css) or sets itself', () => {
    const theme = read(here('../app/assets/css/tokens.generated.css'))
    const defined = new Set([...theme.matchAll(/(--[a-z][a-z0-9-]*):/g)].map((m) => m[1]))
    const missing = new Set<string>()
    for (const file of files) {
      for (const [name] of read(file).matchAll(/--[a-z][a-z0-9-]*[a-z0-9]/g)) {
        if (name.startsWith('--tw-') || OWN.has(name) || defined.has(name)) continue
        // Built from a prefix in code (`--duration-${name}`, `--color-cloth${n}`): checked below.
        if (/^--(duration|ease|color-cloth)$/.test(name)) continue
        missing.add(name)
      }
    }
    expect([...missing]).toEqual([])
    for (let n = 1; n <= CLOTH_COUNT; n++) expect(defined.has(`--color-cloth${n}`)).toBe(true)
  })

  it('leaves the glow to the theme: off in Papier and Blau', () => {
    const tokens = JSON.parse(read(here('../../design/tokens.json')))
    expect(tokens.opacity.glow.$value).toEqual({ papier: 0, blau: 0 })
    expect(tokens.opacity.halo.$value).toEqual({ papier: 0, blau: 0 })
  })
})

describe('a generated cover', () => {
  it('always gives a title the same cloth, one of the six', () => {
    for (const title of ['Dune', 'Die Mitternachtsbibliothek', 'Ü', '']) {
      const cloth = clothOf(title)
      expect(cloth).toBe(clothOf(title))
      expect(cloth).toBeGreaterThanOrEqual(1)
      expect(cloth).toBeLessThanOrEqual(CLOTH_COUNT)
    }
  })

  it('names one, two or many authors in one line', () => {
    expect(formatAuthors([], 'u. a.')).toBe('')
    expect(formatAuthors(['Ann Leckie'], 'u. a.')).toBe('Ann Leckie')
    expect(formatAuthors(['Terry Pratchett', 'Neil Gaiman'], 'u. a.')).toBe('Terry Pratchett & Neil Gaiman')
    expect(formatAuthors(['A', 'B', 'C'], 'u. a.')).toBe('A u. a.')
  })

  it("takes a source's tiny stand-in for no image", () => {
    expect(isBlankCover(1, 1)).toBe(true)
    expect(isBlankCover(180, 270)).toBe(false)
  })

  it('lights a cover of unknown colours in the neutral glow', () => {
    expect(glowOf(null)).toEqual(NEUTRAL_GLOW)
  })
})
