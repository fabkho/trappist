/**
 * The room the chrome takes over the map, and the camera's padding: what MapLibre keeps clear of.
 *
 * MapLibre's `EdgeInsets` accepts nothing but finite, never-negative numbers, and a bad one that gets
 * in does not merely abort one call: an easing interpolates towards it, the camera keeps the NaN, and
 * from then on every frame clones the transform and throws inside the render loop — the map stops
 * drawing (Sentry, 2026-10-31, iOS: one member, three events, `/karte` and `/feed`). So nothing but a
 * finite, sensible value leaves this module.
 *
 * Framework-free, so Vitest drives it in plain Node and a component test (`tests/components/`).
 */

/** Space the chrome takes at the top and the bottom of the map. */
export type Insets = { top: number; bottom: number }

/** MapLibre's `Padding`, as `setPadding` and `easeTo({padding})` take it. */
export type Padding = { top: number; bottom: number; left: number; right: number }

/**
 * No chrome takes more than half the map. A number past that is not chrome but a bad measurement (a
 * floating element read below the viewport, a height of zero), and half the map is the most a camera
 * can keep clear and still have somewhere to put the members.
 */
const MAX_SHARE = 0.5

/**
 * One measurement made usable: a positive, finite number no larger than half of `size`; zero for
 * anything else (no chrome there, a bad read, an element without a layout).
 */
export function edge(value: number | null | undefined, size: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 0
  if (!Number.isFinite(size) || size <= 0) return 0
  return Math.min(value, size * MAX_SHARE)
}

/** The insets as MapLibre reads them, for a map `height` px tall. */
export function insetsPadding(insets: Insets | null | undefined, height: number): Padding {
  return { top: edge(insets?.top, height), bottom: edge(insets?.bottom, height), left: 0, right: 0 }
}

/** A laid-out element has both sides; a detached one (the page kept alive, a display of none) has neither. */
function laidOut(rect: DOMRect): boolean {
  return rect.width > 0 && rect.height > 0
}

/**
 * The insets a laid-out page reports: the chip row's foot above, the chrome below the map's bottom
 * edge, both clamped as `edge` does. `null` while there is nothing to measure — the page is kept alive
 * and detached, mid-reflow, or its elements have no layout — where the caller keeps the value it had
 * rather than the zeros of a page that is not on screen.
 */
export function measureInsets(top: Element | null | undefined, bottom: Element | null | undefined, viewportHeight: number): Insets | null {
  if (!Number.isFinite(viewportHeight) || viewportHeight <= 0) return null
  const band = top?.getBoundingClientRect()
  const below = bottom?.getBoundingClientRect()
  if (!band || !below || !laidOut(band) || !laidOut(below)) return null
  // iOS hands out NaN for an element it has no box for (r10, 2026-10-31): no measurement either.
  if (!Number.isFinite(band.bottom) || !Number.isFinite(below.top)) return null
  return { top: edge(band.bottom, viewportHeight), bottom: edge(viewportHeight - below.top, viewportHeight) }
}

/**
 * What the map keeps: the fresh measurement where the page made one, the insets it had where it made
 * none — a page kept alive and away is detached, and its zeros are not where the chrome sits.
 */
export function keepInsets(previous: Insets, top: Element | null | undefined, bottom: Element | null | undefined, viewportHeight: number): Insets {
  return measureInsets(top, bottom, viewportHeight) ?? previous
}
