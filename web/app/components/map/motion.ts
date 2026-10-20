import { parseDuration, prefersReducedMotion } from '#layers/ui/app/utils/motion'
import { springEasing } from './drop'

/**
 * The map's motion tokens as the page resolved them (docs/MOTION.md, from
 * `design/tokens.json`): the camera flies over `gentle` on the `gentle` curve,
 * markers drop and an avatar pops on the avatar spring (`expressive`, one of
 * the named exceptions), staggered by `expressive.dropStep`. Reduce Motion
 * turns the flight into `standard` and drops the springs and the stagger.
 *
 * Durations go through `parseDuration`: the production stylesheet is minified,
 * so `--duration-standard` reads `.25s` there, not `250ms`; read as a bare
 * number that was a quarter of a millisecond.
 */
export type MapMotion = {
  reduced: boolean
  /** Camera moves (ms). */
  fly: number
  /** The camera's curve, as MapLibre wants it (t in 0–1 → progress). */
  flyEasing: (t: number) => number
  standard: number
  /** `--ease-standard`, for the fades of Reduce Motion. */
  standardEasing: string
  step: number
  spring: { easing: string; duration: number }
}

/** What `readMotion` needs from the page: the computed value of a custom property. */
export type TokenSource = (name: string) => string

/** The four numbers of a `cubic-bezier(x1, y1, x2, y2)`; null for anything else. */
export function bezierPoints(easing: string): [number, number, number, number] | null {
  const points = /cubic-bezier\(([^)]+)\)/.exec(easing)?.[1]?.split(',').map(Number)
  if (!points || points.length !== 4 || points.some(Number.isNaN)) return null
  return points as [number, number, number, number]
}

/** How many halvings `bezierFunction` takes: far below a frame on any duration. */
const BISECTION_STEPS = 24

/**
 * A `cubic-bezier()` easing as a function of time (0–1 → progress), for code
 * that takes a function (MapLibre's camera). Linear for anything that is not one.
 */
export function bezierFunction(easing: string): (t: number) => number {
  const points = bezierPoints(easing)
  if (!points) return (t) => t
  const [x1, y1, x2, y2] = points
  const bezier = (a: number, b: number, s: number) => 3 * a * s * (1 - s) ** 2 + 3 * b * s ** 2 * (1 - s) + s ** 3
  return (t) => {
    if (t <= 0) return 0
    if (t >= 1) return 1
    let low = 0
    let high = 1
    for (let step = 0; step < BISECTION_STEPS; step++) {
      const middle = (low + high) / 2
      if (bezier(x1, x2, middle) < t) low = middle
      else high = middle
    }
    return bezier(y1, y2, (low + high) / 2)
  }
}

/** The map's motion from the tokens (`token` reads one custom property). Pure, so Vitest drives it. */
export function motionFrom(token: TokenSource, reduced: boolean, supportsLinear: (easing: string) => boolean): MapMotion {
  const standard = parseDuration(token('--duration-standard'))
  const number = (name: string) => Number.parseFloat(token(name)) || 0
  const spring = springEasing(number('--expressive-avatar-stiffness'), number('--expressive-avatar-damping'))
  return {
    reduced,
    fly: reduced ? standard : parseDuration(token('--duration-gentle')),
    flyEasing: bezierFunction(token(reduced ? '--ease-standard' : '--ease-gentle')),
    standard,
    standardEasing: token('--ease-standard') || 'linear',
    step: reduced ? 0 : parseDuration(token('--expressive-drop-step')),
    // Browsers without CSS `linear()` get the gentle curve, which still decelerates.
    spring: supportsLinear(spring.easing) ? spring : { ...spring, easing: token('--ease-gentle') || 'linear' },
  }
}

export function readMotion(element: Element): MapMotion {
  const css = getComputedStyle(element)
  return motionFrom(
    (name) => css.getPropertyValue(name).trim(),
    prefersReducedMotion(),
    (easing) => CSS.supports('transition-timing-function', easing),
  )
}
