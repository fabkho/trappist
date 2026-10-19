import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { layerFiles } from '@fabkho/ui/testing/contract.mjs'
import { CLOSE_SHARE, LARGE, closesOnRelease, mediumHeight } from '@/components/member/detents'
import { bezierFunction, motionFrom } from '@/components/map/motion'
import { pushDirection, pushPath } from '@/utils/push'

/**
 * Bookretreats' motion on Libellus' system (docs/MOTION.md): the tokens are the
 * only place a duration or a curve is written, the map reads them in both units
 * the stylesheet may carry, the push goes the right way, and the profile
 * sheet's detents. No stack needed.
 */

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))
const read = (path: string) => readFileSync(path, 'utf8')

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return files(path)
    return /\.(vue|ts|css)$/.test(name) && name !== 'tokens.generated.css' ? [path] : []
  })
}

describe('the motion tokens', () => {
  const tokens = JSON.parse(read(here('../../design/tokens.json')))

  it("are Libellus' durations and curves, plus the map's camera", () => {
    const ms = Object.fromEntries(Object.entries(tokens.duration).filter(([k]) => !k.startsWith('$')).map(([k, v]) => [k, (v as { $value: number }).$value]))
    expect(ms).toEqual({
      instant: 100,
      quick: 150,
      standard: 250,
      exit: 200,
      sheet: 380,
      sheetExit: 260,
      overlay: 340,
      overlayExit: 240,
      keyboard: 250,
      caret: 1100,
      wave: 1600,
      gentle: 450,
    })
    expect(tokens.easing.standard.$value).toEqual([0.2, 0, 0, 1])
    expect(tokens.easing.exit.$value).toEqual([0.4, 0, 1, 1])
    expect(tokens.easing.sheet.$value).toEqual([0.32, 0.72, 0, 1])
    expect(tokens.easing.keyboard.$value).toEqual([0.1, 0.76, 0.55, 0.9])
    expect(tokens.easing.wave.$value).toEqual([0.45, 0, 0.55, 1])
  })

  it('keep the exceptions in their own group, every one of them used', () => {
    const app = [...files(here('../app')), ...layerFiles(process.env.UI_LAYER || here('../node_modules/@fabkho/ui'))].map(read).join('\n')
    for (const name of Object.keys(tokens.expressive).filter((k) => !k.startsWith('$'))) {
      const css = `--expressive-${name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase()}`
      expect(app.includes(css), css).toBe(true)
    }
  })

  it('are the only place a curve is written: no cubic-bezier() and no raw ease keyword in the app', () => {
    const offenders: string[] = []
    for (const file of files(here('../app'))) {
      // The map's bezier reader names the function in its own code and comments.
      if (file.endsWith('components/map/motion.ts')) continue
      const source = read(file)
      if (/cubic-bezier\(\s*[\d.]/.test(source)) offenders.push(`${file}: cubic-bezier`)
      if (/(transition|animation)[^;{}]*\b(ease-in|ease-out|ease-in-out|ease)\b(?![-\w])/.test(source)) offenders.push(`${file}: raw ease`)
      if (/['"`](ease-in|ease-out|ease-in-out)['"`]/.test(source)) offenders.push(`${file}: raw ease (script)`)
      if (/\bease-(in|out|in-out)\b(?!-)/.test(source.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, ''))) offenders.push(`${file}: ease class`)
    }
    expect(offenders).toEqual([])
  })
})

describe('the map reads its motion from the tokens', () => {
  const page = (values: Record<string, string>) => (name: string) => values[name] ?? ''
  const tokens = {
    '--duration-standard': '250ms',
    '--duration-gentle': '450ms',
    '--ease-standard': 'cubic-bezier(0.2, 0, 0, 1)',
    '--ease-gentle': 'cubic-bezier(0.22, 1, 0.36, 1)',
    '--expressive-drop-step': '40ms',
    '--expressive-avatar-stiffness': '400',
    '--expressive-avatar-damping': '22',
  }
  /** The same tokens as the minified production stylesheet writes them. */
  const minified = {
    ...tokens,
    '--duration-standard': '.25s',
    '--duration-gentle': '.45s',
    '--expressive-drop-step': '.04s',
    '--ease-gentle': 'cubic-bezier(.22,1,.36,1)',
  }

  it('in milliseconds and in seconds alike (the minified stylesheet says .25s)', () => {
    for (const values of [tokens, minified]) {
      const motion = motionFrom(page(values), false, () => true)
      expect(motion.fly).toBe(450)
      expect(motion.standard).toBe(250)
      expect(motion.step).toBe(40)
      expect(motion.spring.easing).toMatch(/^linear\(/)
      expect(motion.flyEasing(0.5)).toBeGreaterThan(0.9)
    }
  })

  it('with Reduce Motion: the camera on `standard`, no stagger', () => {
    const motion = motionFrom(page(tokens), true, () => true)
    expect(motion.fly).toBe(250)
    expect(motion.step).toBe(0)
  })

  it('without CSS linear(): the drop decelerates on the gentle curve', () => {
    expect(motionFrom(page(tokens), false, () => false).spring.easing).toBe('cubic-bezier(0.22, 1, 0.36, 1)')
  })

  it('draws a cubic-bezier as a function for the camera', () => {
    const quint = bezierFunction('cubic-bezier(0.22, 1, 0.36, 1)')
    expect(quint(0)).toBe(0)
    expect(quint(1)).toBe(1)
    // Close to easeOutQuint, the curve the camera flew on before.
    for (const t of [0.1, 0.3, 0.5, 0.7, 0.9]) expect(Math.abs(quint(t) - (1 - (1 - t) ** 5))).toBeLessThan(0.05)
    expect(bezierFunction('linear')(0.37)).toBe(0.37)
  })
})

describe('the push', () => {
  it('goes down a path forwards and up it back', () => {
    expect(pushDirection('/profil/einstellungen', '/profil')).toBe('push')
    expect(pushDirection('/profil/einstellungen/blockiert', '/profil/einstellungen')).toBe('push')
    expect(pushDirection('/inbox/abc', '/inbox')).toBe('push')
    expect(pushDirection('/orga/mitglieder/abc', '/orga')).toBe('push')
    expect(pushDirection('/profil', '/profil/einstellungen')).toBe('back')
    expect(pushDirection('/orga/wochenenden', '/orga/wochenenden/abc')).toBe('back')
  })

  it('changes at once between tabs, for a query, and between two trees', () => {
    expect(pushDirection('/inbox', '/karte')).toBeNull()
    expect(pushDirection('/karte', '/karte')).toBeNull()
    expect(pushDirection('/karte', '/profil/einstellungen')).toBeNull()
    expect(pushDirection('/inbox/abc', '/karte')).toBeNull()
    expect(pushDirection('/profilx', '/profil')).toBeNull()
  })

  it('puts a page that names its parent under it (Konto löschen, Rechtliches)', () => {
    const kontoLoeschen = pushPath('/profil/konto-loeschen', '/profil/einstellungen')
    expect(pushDirection(kontoLoeschen, '/profil/einstellungen')).toBe('push')
    expect(pushDirection('/profil/einstellungen', kontoLoeschen)).toBe('back')
    expect(pushDirection(pushPath('/rechtliches/datenschutz', '/profil/einstellungen'), '/sign-up')).toBeNull()
    expect(pushPath('/profil', undefined)).toBe('/profil')
  })

  it('takes a trailing slash for the same page', () => {
    expect(pushDirection('/profil/', '/profil')).toBeNull()
    expect(pushDirection('/profil/einstellungen/', '/profil')).toBe('push')
  })
})

describe("the profile sheet's detents", () => {
  it('medium is the grabber, head and footer, rounded down, never as tall as large', () => {
    expect(mediumHeight([21.5, 180.4, 98.9], 844)).toBe(300)
    expect(mediumHeight([400, 400], 600)).toBe(Math.floor(600 * (LARGE - 0.1)))
  })

  it('a drag released far enough below medium closes, a shorter one settles back', () => {
    const viewport = 844
    const medium = 300
    const atMedium = viewport - medium
    expect(closesOnRelease(atMedium, viewport, medium)).toBe(false)
    expect(closesOnRelease(atMedium + medium * CLOSE_SHARE, viewport, medium)).toBe(false)
    expect(closesOnRelease(atMedium + medium * CLOSE_SHARE + 1, viewport, medium)).toBe(true)
    // From large: well above medium, it never closes.
    expect(closesOnRelease(viewport * (1 - LARGE), viewport, medium)).toBe(false)
  })
})
