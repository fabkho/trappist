import { mercator, unmercator, worldSize, type LngLat } from './geo'

/**
 * Overlapping markers fold into one circle that carries the count
 * (docs/DESIGN.md §6, #11). The markers are faces drawn in HTML, not a symbol
 * layer, so the folding is ours: agglomerative, on the screen, at the zoom the
 * camera came to rest at. Closest pair first, merged at their weighted centre,
 * until no two circles are nearer than `radius` pixels. With ~50 members that
 * is a few thousand distances per camera stop, and it does not depend on the
 * order the members came in, so a cluster is the same cluster every time.
 */

export type ClusterPoint = { id: string; lng: number; lat: number }

export type Group = {
  /** A member's own id for a single marker; `c:` and the sorted ids for a cluster. */
  key: string
  /** Sorted, so the key names the same set whatever the order. */
  ids: string[]
  /** The weighted centre, where the circle sits. */
  lngLat: LngLat
}

/**
 * A pin is 44 px across (the 40 px face and its 2 px ring; a cluster's circle is the same size). Two
 * pins touch at 44 px, so folding only below 48 left faces that were all but touching apart: members
 * did not see that there were several. The radius is the pin's diameter plus a margin of 20 px, so
 * faces fold well before they touch and a pin always has some air around it; 64 px is about 16 % of a
 * phone's width, which at the first zoom still leaves the cities apart that are far enough from each
 * other.
 */
export const CLUSTER_RADIUS = 64

type Working = { ids: string[]; x: number; y: number }

/**
 * Groups `points` as they would overlap at `zoom`. `radius` 0 never groups:
 * at the deepest zoom nothing is folded any more (a cluster could not be
 * expanded by zooming), so faces may touch there.
 */
export function clusterPoints(points: ClusterPoint[], zoom: number, radius = CLUSTER_RADIUS): Group[] {
  const scale = worldSize(zoom)
  const sorted = [...points].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const groups: Working[] = sorted.map((p) => {
    const m = mercator(p.lng, p.lat)
    return { ids: [p.id], x: m.x * scale, y: m.y * scale }
  })

  if (radius > 0) {
    for (;;) {
      let best = Infinity
      let bi = -1
      let bj = -1
      for (let i = 0; i < groups.length; i++) {
        for (let j = i + 1; j < groups.length; j++) {
          const d = Math.hypot(groups[i]!.x - groups[j]!.x, groups[i]!.y - groups[j]!.y)
          if (d < best) {
            best = d
            bi = i
            bj = j
          }
        }
      }
      if (bi < 0 || best >= radius) break
      const a = groups[bi]!
      const b = groups[bj]!
      const n = a.ids.length + b.ids.length
      groups[bi] = {
        ids: [...a.ids, ...b.ids].sort(),
        x: (a.x * a.ids.length + b.x * b.ids.length) / n,
        y: (a.y * a.ids.length + b.y * b.ids.length) / n,
      }
      groups.splice(bj, 1)
    }
  }

  return groups.map((g) => ({
    key: g.ids.length === 1 ? g.ids[0]! : `c:${g.ids.join(',')}`,
    ids: g.ids,
    lngLat: unmercator(g.x / scale, g.y / scale),
  }))
}

/**
 * Where tapping a cluster flies to (MOTION.md "Fly"): the first zoom, in
 * quarter steps, at which its members no longer all fold together, plus half a
 * step so the faces arrive with room between them, at least one level deeper
 * than now and never past `maxZoom` (where nothing folds).
 */
export function expansionZoom(
  members: ClusterPoint[],
  zoom: number,
  maxZoom: number,
  radius = CLUSTER_RADIUS,
): number {
  for (let z = zoom + 0.25; z < maxZoom; z += 0.25) {
    if (clusterPoints(members, z, radius).length > 1) return Math.min(maxZoom, Math.max(zoom + 1, z + 0.5))
  }
  return maxZoom
}
