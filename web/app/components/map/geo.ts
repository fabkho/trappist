/**
 * The map's camera rules and the one projection the clustering needs.
 * Framework-free, so Vitest drives it in plain Node (tests/map-helpers.test.ts).
 */

export type LngLat = [lng: number, lat: number]
export type Bounds = [southWest: LngLat, northEast: LngLat]

/** Germany's outline, rounded outwards: what the first view fits. */
export const GERMANY: Bounds = [
  [5.87, 47.27],
  [15.04, 55.06],
]

/**
 * How far the camera may wander: Germany plus a margin, so a pin on the border
 * can still be centred clear of the filter band and the tab bar. Taller than
 * it looks necessary: MapLibre keeps the whole screen inside these bounds, and
 * a phone in standalone mode is tall enough that Germany would otherwise not
 * fit its width at the zoom the screen's height forces.
 */
export const MAX_BOUNDS: Bounds = [
  [1.5, 43.5],
  [19.5, 58.5],
]

/** Germany fills a phone at about 5; nothing beyond street level, where the pins are ~2 km off anyway. */
export const MIN_ZOOM = 4.5
export const MAX_ZOOM = 13
/** "Zu meinem Ort" never zooms out, and in at least this far. */
export const LOCATE_ZOOM = 9
/** Alone on the map, her face is shown with her region around it. */
export const REGION_ZOOM = 6.5

/**
 * Web Mercator in [0, 1] (MapLibre's own projection), the north-west corner at
 * 0/0. At zoom `z` the world is `512 · 2^z` pixels wide (512 px tiles), so a
 * distance in pixels is the distance here times `worldSize(z)`.
 */
export function mercator(lng: number, lat: number): { x: number; y: number } {
  const clamped = Math.max(-85.051129, Math.min(85.051129, lat))
  const phi = (clamped * Math.PI) / 180
  return {
    x: (lng + 180) / 360,
    y: (1 - Math.log(Math.tan(Math.PI / 4 + phi / 2)) / Math.PI) / 2,
  }
}

/** The inverse of `mercator`. */
export function unmercator(x: number, y: number): LngLat {
  const lng = x * 360 - 180
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI
  return [lng, lat]
}

export const worldSize = (zoom: number) => 512 * 2 ** zoom
