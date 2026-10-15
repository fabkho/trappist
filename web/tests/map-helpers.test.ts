import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { CLUSTER_RADIUS, clusterPoints, expansionZoom, type ClusterPoint } from '@/components/map/cluster'
import { DROP_MAX, dropDelays, springEasing } from '@/components/map/drop'
import { GERMANY, MAX_BOUNDS, mercator, unmercator, worldSize } from '@/components/map/geo'
import { OBSTACLE_SIZE, obstacleData, shelterGrid } from '@/components/map/obstacles'
import { MAP_FONTS, MAP_TOKENS, themedPaint, themeStyle, tokenRefs, type MapColors } from '@/components/map/style'
import { clusterMembers, memberFaces } from '@/components/map/faces'
import { isLonely, membersFor, orderWeekends, ownWeekendIds, restoreFilter } from '@/components/map/weekends'
import type { MapMember } from '@/data/members'
import type { Weekend } from '@/data/profile'

// ------------------------------------------------ her second place (r10)

describe('the faces of a member with two places', () => {
  it('draws one face per place, each named after its own city', () => {
    const faces = memberFaces([member('me', [], true, false, 'Greifswald')])
    expect(faces.map((face) => face.key)).toEqual(['me#1', 'me#2'])
    expect(faces.map((face) => face.city)).toEqual(['Leipzig', 'Greifswald'])
    // Both are hers: either pin opens the same profile.
    expect(faces.map((face) => face.member.id)).toEqual(['me', 'me'])
  })

  it('leaves a member without a second place one face, and a half-written place none', () => {
    expect(memberFaces([member('ida', [])])).toHaveLength(1)
    const half = { ...member('lea', []), city2: null, lat2: 54.09, lng2: 13.38 }
    expect(memberFaces([half])).toHaveLength(1)
  })

  it('counts a member once when both her places fold into one cluster', () => {
    const faces = memberFaces([member('me', [], true, false, 'Leipzig'), member('ida', [])])
    expect(clusterMembers(faces).map((face) => face.id)).toEqual(['me', 'ida'])
  })
})

/**
 * The map's pure rules (#10, #11, #13): how faces fold into clusters, the order
 * they drop in, the weekend filter, and the style that is kept in step with the
 * design tokens. No stack needed; plain functions.
 */

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')

// ------------------------------------------------------------------ geo

describe('the projection', () => {
  it('round-trips a point and grows by a factor two per zoom level', () => {
    const leipzig = mercator(12.3731, 51.3397)
    const [lng, lat] = unmercator(leipzig.x, leipzig.y)
    expect(lng).toBeCloseTo(12.3731, 6)
    expect(lat).toBeCloseTo(51.3397, 6)
    expect(worldSize(6) / worldSize(5)).toBe(2)
  })

  it('keeps Germany inside the bounds the camera may wander in', () => {
    const [[w, s], [e, n]] = GERMANY
    const [[bw, bs], [be, bn]] = MAX_BOUNDS
    expect(bw).toBeLessThan(w)
    expect(bs).toBeLessThan(s)
    expect(be).toBeGreaterThan(e)
    expect(bn).toBeGreaterThan(n)
  })
})

// -------------------------------------------------------------- clusters

/** A point `dx`/`dy` pixels from Leipzig at `zoom`. */
function near(id: string, dx: number, dy: number, zoom: number): ClusterPoint {
  const base = mercator(12.3731, 51.3397)
  const [lng, lat] = unmercator(base.x + dx / worldSize(zoom), base.y + dy / worldSize(zoom))
  return { id, lng, lat }
}

describe('clusterPoints', () => {
  it('leaves faces alone that do not overlap', () => {
    const groups = clusterPoints([near('a', 0, 0, 8), near('b', CLUSTER_RADIUS + 1, 0, 8)], 8)
    expect(groups.map((g) => g.key).sort()).toEqual(['a', 'b'])
  })

  it('folds overlapping faces into one cluster at their centre, keyed by its members', () => {
    const groups = clusterPoints([near('b', 0, 0, 8), near('a', 20, 0, 8)], 8)
    expect(groups).toHaveLength(1)
    expect(groups[0]!.key).toBe('c:a,b')
    expect(groups[0]!.ids).toEqual(['a', 'b'])
    const centre = near('x', 10, 0, 8)
    expect(groups[0]!.lngLat[0]).toBeCloseTo(centre.lng, 6)
    expect(groups[0]!.lngLat[1]).toBeCloseTo(centre.lat, 6)
  })

  it('folds faces well before they touch: a 44 px pin and a margin of air', () => {
    // 56 px apart: the 44 px pins are 12 px apart, and still fold.
    expect(clusterPoints([near('a', 0, 0, 8), near('b', 56, 0, 8)], 8)).toHaveLength(1)
    // The radius is the pin's diameter plus a margin, not less than the diameter.
    expect(CLUSTER_RADIUS).toBeGreaterThanOrEqual(44 + 12)
  })

  it('gives the same clusters whatever order the members came in', () => {
    const points = [near('a', 0, 0, 7), near('b', 30, 0, 7), near('c', 60, 0, 7), near('d', 300, 0, 7)]
    const keys = (list: ClusterPoint[]) => clusterPoints(list, 7).map((g) => g.key).sort()
    expect(keys([...points].reverse())).toEqual(keys(points))
  })

  it('merges the closest pair first, so a chain does not swallow its far end', () => {
    // a–b 10 px apart, c a hair under the radius from b: a and b fold, their centre is just out of c's reach.
    const groups = clusterPoints([near('a', 0, 0, 7), near('b', 10, 0, 7), near('c', CLUSTER_RADIUS + 6, 0, 7)], 7)
    expect(groups.map((g) => g.key).sort()).toEqual(['c', 'c:a,b'])
  })

  it('folds her own face like any other: it joins the group it overlaps, and stays alone where nothing does', () => {
    const near1 = clusterPoints([near('me', 0, 0, 8), near('a', 30, 0, 8), near('far', 400, 0, 8)], 8)
    expect(near1.map((g) => g.key).sort()).toEqual(['c:a,me', 'far'])
    expect(near1.find((g) => g.ids.includes('me'))!.ids).toEqual(['a', 'me'])
    // Nobody close: her face is a group of one, drawn as her own pin.
    expect(clusterPoints([near('me', 0, 0, 8), near('far', 400, 0, 8)], 8).find((g) => g.ids.includes('me'))!.key).toBe('me')
    // Deepest zoom: nothing folds, her face included.
    expect(clusterPoints([near('me', 0, 0, 13), near('a', 1, 0, 13)], 13, 0)).toHaveLength(2)
  })

  it('folds nothing with radius 0, the deepest zoom', () => {
    expect(clusterPoints([near('a', 0, 0, 13), near('b', 1, 0, 13)], 13, 0)).toHaveLength(2)
  })

  it('handles fifty members quickly', () => {
    const points = Array.from({ length: 50 }, (_, i) => near(`m${i}`, (i % 10) * 7, Math.floor(i / 10) * 7, 5))
    const started = performance.now()
    const groups = clusterPoints(points, 5)
    expect(performance.now() - started).toBeLessThan(50)
    expect(groups.flatMap((g) => g.ids).sort()).toEqual(points.map((p) => p.id).sort())
  })
})

describe('expansionZoom', () => {
  it('flies at least one level deeper, to where the members come apart', () => {
    // 20 px apart at zoom 6: apart from 48 px on, i.e. a bit over 1.25 levels deeper.
    const members = [near('a', 0, 0, 6), near('b', 20, 0, 6)]
    const zoom = expansionZoom(members, 6, 13)
    expect(zoom).toBeGreaterThanOrEqual(7)
    expect(clusterPoints(members, zoom)).toHaveLength(2)
    expect(zoom).toBeLessThanOrEqual(6 + Math.log2(CLUSTER_RADIUS / 20) + 0.75)
  })

  it('stops at the deepest zoom for members on the same spot', () => {
    expect(expansionZoom([near('a', 0, 0, 6), near('b', 0, 0, 6)], 6, 13)).toBe(13)
  })
})

// ------------------------------------------------------------------ drop

describe('dropDelays', () => {
  it('staggers the faces nearest the centre first, at most fifteen, the rest at once', () => {
    const items = Array.from({ length: 20 }, (_, i) => ({ key: `m${i}`, x: 200 + (19 - i) * 10, y: 300 }))
    const delays = dropDelays(items, { x: 200, y: 300 }, 40)
    expect(delays.get('m19')).toBe(0)
    expect(delays.get('m18')).toBe(40)
    expect(delays.get('m5')).toBe((DROP_MAX - 1) * 40)
    expect(delays.get('m4')).toBeNull()
    expect([...delays.values()].filter((d) => d !== null)).toHaveLength(DROP_MAX)
  })

  it('does not stagger when the step is 0 (Reduce Motion)', () => {
    const delays = dropDelays([{ key: 'a', x: 0, y: 0 }, { key: 'b', x: 9, y: 9 }], { x: 0, y: 0 }, 0)
    expect([...delays.values()]).toEqual([0, 0])
  })
})

describe('springEasing', () => {
  it('draws spring.avatar as a linear() curve that overshoots once and comes to rest', () => {
    const { easing, duration } = springEasing(400, 22)
    const values = easing.slice('linear('.length, -1).split(', ').map(Number)
    expect(values[0]).toBe(0)
    expect(values.at(-1)).toBe(1)
    expect(Math.max(...values)).toBeGreaterThan(1)
    expect(Math.max(...values)).toBeLessThan(1.15)
    expect(duration).toBeGreaterThan(300)
    expect(duration).toBeLessThan(700)
  })

  it('never overshoots once critically damped', () => {
    const values = springEasing(100, 20).easing.slice(7, -1).split(', ').map(Number)
    expect(Math.max(...values)).toBeLessThanOrEqual(1)
  })
})

// ------------------------------------------------------------ the filter

const member = (id: string, weekendIds: string[], isMe = false, isHost = false, second: string | null = null): MapMember => ({
  id,
  name: id,
  age: 30,
  city: 'Leipzig',
  lat: 51.34,
  lng: 12.37,
  city2: second,
  lat2: second ? 54.09 : null,
  lng2: second ? 13.38 : null,
  avatarUrl: null,
  weekendIds,
  isMe,
  isHost,
})

const weekend = (id: string): Weekend => ({
  id,
  title: id,
  startsOn: '2026-01-01',
  endsOn: '2026-01-03',
  location: 'Eifel',
})

describe('the weekend filter', () => {
  const me = member('me', ['w1'], true)
  const anna = member('anna', ['w1', 'w2'])
  const clara = member('clara', ['w2'])

  it('shows everybody under "Alle"', () => {
    expect(membersFor([me, anna, clara], null)).toEqual([me, anna, clara])
  })

  it('keeps the members of one weekend, and always her own pin', () => {
    expect(membersFor([me, anna, clara], 'w2')).toEqual([me, anna, clara])
    expect(membersFor([me, anna, clara], 'w1')).toEqual([me, anna])
    expect(membersFor([me, anna, clara], 'w3')).toEqual([me])
  })

  it('shows the host under every weekend, picked or not (she is at all of them)', () => {
    const nina = member('nina', [], false, true)
    expect(membersFor([me, anna, clara, nina], 'w1')).toEqual([me, anna, nina])
    expect(membersFor([me, anna, clara, nina], 'w3')).toEqual([me, nina])
  })

  it('calls the map lonely below two members', () => {
    expect(isLonely([me])).toBe(true)
    expect(isLonely([])).toBe(true)
    expect(isLonely([me, anna])).toBe(false)
  })

  it('offers her own weekends first, each part in the catalogue order', () => {
    const order = orderWeekends([weekend('w4'), weekend('w3'), weekend('w2'), weekend('w1')], ['w1', 'w3'])
    expect(order.map((w) => w.id)).toEqual(['w3', 'w1', 'w4', 'w2'])
  })

  it('names the weekends she was at herself, and none for the host (she is at all of them)', () => {
    expect(ownWeekendIds(member('me', ['w1', 'w3'], true))).toEqual(['w1', 'w3'])
    expect(ownWeekendIds(member('nina', [], false, true))).toEqual([])
    expect(ownWeekendIds(null)).toEqual([])
  })

  it('restores a saved weekend only while it still has a chip', () => {
    expect(restoreFilter('w1', [weekend('w1')])).toBe('w1')
    expect(restoreFilter('gone', [weekend('w1')])).toBeNull()
    expect(restoreFilter(null, [weekend('w1')])).toBeNull()
  })
})

// ------------------------------------------------------------- the style

describe('the map style', () => {
  const style = JSON.parse(read('../app/assets/map/style.json'))
  const theme = read('../app/assets/css/tokens.generated.css')

  /** The generated theme's value of `--color-<token>`, the one source of the palette. */
  const tokenValue = (token: string) => theme.match(new RegExp(`--color-${token}: ([^;]+);`))?.[1]

  it('names colours only as design tokens the theme defines, never as hex', () => {
    expect(JSON.stringify(style)).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i)
    for (const token of tokenRefs(style)) {
      expect(Object.keys(MAP_TOKENS)).toContain(token)
      expect(tokenValue(token), token).toBeTruthy()
    }
  })

  it('draws land in surface, water in mapWater, roads in mapRoad, labels in inkFaint, state borders in hairline, country borders in hairlineStrong (DESIGN.md §8)', () => {
    const layer = (id: string) => style.layers.find((l: { id: string }) => l.id === id)
    expect(layer('land').paint['background-color']).toBe('@surface')
    expect(layer('water').paint['fill-color']).toBe('@map-water')
    expect(layer('border-country').paint['line-color']).toBe('@hairline-strong')
    expect(layer('border-state').paint['line-color']).toBe('@hairline')
    expect(layer('road-minor').paint['line-color']).toBe('@map-road')
    expect(layer('road-major').paint['line-color']).toBe('@map-road-major')
    for (const l of style.layers.filter((l: { type: string }) => l.type === 'symbol')) {
      expect(l.paint['text-color']).toBe('@ink-faint')
      for (const font of l.layout['text-font']) expect(MAP_FONTS).toContain(font)
    }
  })

  it('has no roads below zoom 9, no POIs and no icons', () => {
    const roads = style.layers.filter((l: { 'source-layer'?: string }) => l['source-layer'] === 'transportation')
    expect(roads.length).toBeGreaterThan(0)
    for (const road of roads) expect(road.minzoom).toBeGreaterThanOrEqual(9)
    expect(style.layers.some((l: { 'source-layer'?: string }) => l['source-layer'] === 'poi')).toBe(false)
    expect(style.sprite).toBeUndefined()
    expect(JSON.stringify(style)).not.toContain('icon-image')
  })

  it('becomes a MapLibre style with the palette and the app fonts put in', () => {
    const colors = Object.fromEntries(Object.keys(MAP_TOKENS).map((t) => [t, tokenValue(t)!])) as MapColors
    const themed = themeStyle(style, colors, { 'Geist Regular': '/r.woff2', 'Geist Medium': '/m.woff2' })
    expect(tokenRefs(themed)).toEqual([])
    expect(themed.layers[0]).toMatchObject({ paint: { 'background-color': tokenValue('surface') } })
    expect(themed['font-faces']).toEqual({ 'Geist Regular': '/r.woff2', 'Geist Medium': '/m.woff2' })
    // The source stays OpenFreeMap's, keyless.
    expect(themed.sources.openmaptiles).toEqual({ type: 'vector', url: 'https://tiles.openfreemap.org/planet' })
  })

  it('re-colours a map on screen paint property by paint property when the theme changes', () => {
    const colors = Object.fromEntries(Object.keys(MAP_TOKENS).map((t) => [t, `#${t.length}`])) as MapColors
    const paint = themedPaint(style, colors)
    // Every token the style names is in it, and nothing else is.
    expect(tokenRefs(paint)).toEqual([])
    expect(paint).toContainEqual({ layer: 'land', property: 'background-color', value: colors.surface })
    expect(paint).toContainEqual({ layer: 'water', property: 'fill-color', value: colors['map-water'] })
    const tokenProps = style.layers.flatMap((l: { paint?: Record<string, unknown> }) =>
      Object.values(l.paint ?? {}).filter((v) => tokenRefs(v).length > 0),
    )
    expect(paint).toHaveLength(tokenProps.length)
  })

  it('refuses a token the palette does not have', () => {
    const colors = Object.fromEntries(Object.keys(MAP_TOKENS).map((t) => [t, '#000'])) as MapColors
    expect(() => themeStyle({ paint: { x: '@hotPink' } }, colors, { 'Geist Regular': '', 'Geist Medium': '' })).toThrow(
      /unknown token: @hotPink/,
    )
  })
})

// ------------------------------------------------------------ obstacles

/**
 * Place names never lie under a face (docs/DESIGN.md §8): every face and cluster, and the strip of
 * chips over the top, stand on the map as invisible obstacles that MapLibre places labels around
 * (components/map/obstacles.ts). That MapLibre then drops a name is the library's; what is ours
 * is where the obstacles are.
 */
describe('the obstacles under the faces', () => {
  it('is one point per marker, at the marker\'s place, and none for none', () => {
    const points: [number, number][] = [
      [12.3731, 51.3397],
      [9.9937, 53.5511],
    ]
    const data = obstacleData(points)
    expect(data.features.map((f) => f.geometry.coordinates)).toEqual(points)
    expect(data.features.every((f) => f.geometry.type === 'Point')).toBe(true)
    expect(obstacleData([]).features).toEqual([])
  })

  it('covers the strip of chips edge to edge with squares the size of a marker', () => {
    const width = 393
    const height = 56
    const grid = shelterGrid(width, height)
    const half = OBSTACLE_SIZE / 2
    const cols = Math.ceil(width / OBSTACLE_SIZE)
    const rows = Math.ceil(height / OBSTACLE_SIZE)
    expect(grid).toHaveLength(cols * rows)
    // Flush with the left and right edge, and the last row ends exactly at the bottom of the strip.
    expect(Math.min(...grid.map((p) => p.x))).toBe(half)
    expect(Math.max(...grid.map((p) => p.x))).toBe(width - half)
    expect(Math.max(...grid.map((p) => p.y))).toBe(height - half)
    // No gap wider than one square: nothing can slip between two obstacles.
    const xs = [...new Set(grid.map((p) => p.x))].sort((a, b) => a - b)
    for (let i = 1; i < xs.length; i++) expect(xs[i]! - xs[i - 1]!).toBeLessThanOrEqual(OBSTACLE_SIZE)
  })

  it('puts a single square in the middle of a narrow strip, and nothing under no strip', () => {
    expect(shelterGrid(30, 30)).toEqual([{ x: 15, y: 30 - OBSTACLE_SIZE / 2 }])
    expect(shelterGrid(0, 56)).toEqual([])
    expect(shelterGrid(393, 0)).toEqual([])
    expect(shelterGrid(-1, -1)).toEqual([])
  })
})
