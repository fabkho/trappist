import type { StyleSpecification } from 'maplibre-gl'

/**
 * The map's look (docs/DESIGN.md §8): `assets/map/style.json`, derived from
 * OpenFreeMap's Positron and cut down to land, water, borders, roads from zoom
 * 9 and place names. It names colours as `@<token>` instead of hex, so the
 * palette stays in `design/tokens.json`: `themeStyle` puts the generated
 * tokens' values in, read off the page (`--color-<token>`), and hands MapLibre
 * the app's own Geist files as `font-faces` for the labels.
 * Framework-free, so Vitest drives it in plain Node.
 */

/**
 * Every token the style may name, with the CSS variable that carries it. Spelled
 * out so Tailwind keeps the variables even where no utility class uses them.
 */
export const MAP_TOKENS = {
  surface: 'var(--color-surface)',
  'map-water': 'var(--color-map-water)',
  'map-road': 'var(--color-map-road)',
  'map-road-major': 'var(--color-map-road-major)',
  hairline: 'var(--color-hairline)',
  'hairline-strong': 'var(--color-hairline-strong)',
  'ink-faint': 'var(--color-ink-faint)',
} as const

export type MapToken = keyof typeof MAP_TOKENS
export type MapColors = Record<MapToken, string>

/** The fonts the style's `text-font` names; the URLs are the app's own woff2 files. */
export const MAP_FONTS = ['Geist Regular', 'Geist Medium'] as const
export type MapFonts = Record<(typeof MAP_FONTS)[number], string>

const isToken = (value: string): value is MapToken => value in MAP_TOKENS

/** Every `@token` the style refers to, for the test that keeps it and the palette in step. */
export function tokenRefs(style: unknown): string[] {
  const found = new Set<string>()
  const walk = (node: unknown) => {
    if (typeof node === 'string' && node.startsWith('@')) found.add(node.slice(1))
    else if (Array.isArray(node)) node.forEach(walk)
    else if (node && typeof node === 'object') Object.values(node).forEach(walk)
  }
  walk(style)
  return [...found].sort()
}

/** The style with real colours and the app's fonts. An unknown `@token` is a bug, not a grey map. */
export function themeStyle(base: unknown, colors: MapColors, fonts: MapFonts): StyleSpecification {
  const replace = (node: unknown): unknown => {
    if (typeof node === 'string' && node.startsWith('@')) {
      const name = node.slice(1)
      if (!isToken(name)) throw new Error(`Map style names an unknown token: ${node}`)
      return colors[name]
    }
    if (Array.isArray(node)) return node.map(replace)
    if (node && typeof node === 'object') {
      return Object.fromEntries(Object.entries(node).map(([key, value]) => [key, replace(value)]))
    }
    return node
  }
  const style = replace(base) as StyleSpecification
  return { ...style, 'font-faces': { ...fonts } }
}

/** The tokens' values as the page resolved them, from `design/tokens.json` via the generated theme. */
export function readColors(element: Element): MapColors {
  const css = getComputedStyle(element)
  const entries = (Object.keys(MAP_TOKENS) as MapToken[]).map((token) => {
    const value = css.getPropertyValue(`--color-${token}`).trim()
    if (!value) throw new Error(`The theme does not define --color-${token}`)
    return [token, value] as const
  })
  return Object.fromEntries(entries) as MapColors
}

/** One paint property of one layer, as `map.setPaintProperty` takes it. */
export type ThemedPaint = { layer: string; property: string; value: unknown }

/**
 * Every paint property the palette colours, with its value in `colors`: what a
 * map already on screen sets when the theme changes under it (Papier ↔ Blau),
 * so its camera, its faces and its own added layers stay as they are.
 */
export function themedPaint(base: unknown, colors: MapColors): ThemedPaint[] {
  const layers = (base as { layers?: { id: string; paint?: Record<string, unknown> }[] }).layers ?? []
  const fonts = Object.fromEntries(MAP_FONTS.map((font) => [font, ''])) as MapFonts
  const themed = themeStyle({ layers }, colors, fonts).layers as { id: string; paint?: Record<string, unknown> }[]
  return layers.flatMap((layer, i) =>
    Object.entries(layer.paint ?? {})
      .filter(([, value]) => tokenRefs(value).length > 0)
      .map(([property]) => ({ layer: layer.id, property, value: themed[i]!.paint![property] })),
  )
}
