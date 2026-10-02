/**
 * docs/MOTION.md "Drop": markers arrive with opacity 0→1 and translateY −12→0
 * on `spring.avatar`, staggered by their distance from the centre of the map —
 * at most 15 of them; the rest appear at once, so fifty faces never queue up.
 * Framework-free, so Vitest drives it in plain Node.
 */

/** MOTION.md: how far a marker falls before it lands. */
export const DROP_OFFSET = 12
/** MOTION.md: only the first fifteen are staggered. */
export const DROP_MAX = 15

export type Placed = { key: string; x: number; y: number }

/**
 * The delay of every newly shown marker, nearest to `centre` first and `step`
 * apart; `null` for those beyond `max`, which appear without a Drop.
 */
export function dropDelays(
  items: Placed[],
  centre: { x: number; y: number },
  step: number,
  max = DROP_MAX,
): Map<string, number | null> {
  const ordered = items
    .map((item) => ({ key: item.key, d: Math.hypot(item.x - centre.x, item.y - centre.y) }))
    .sort((a, b) => a.d - b.d || (a.key < b.key ? -1 : 1))
  return new Map(ordered.map((item, i) => [item.key, i < max ? i * step : null]))
}

/**
 * A spring as a CSS easing: `spring.avatar` (stiffness 400, damping 22, mass 1)
 * overshoots a little and settles, which `linear()` can draw point by point.
 * `duration` is when it stays within half a percent of rest.
 */
export function springEasing(
  stiffness: number,
  damping: number,
  mass = 1,
  points = 40,
): { easing: string; duration: number } {
  const w0 = Math.sqrt(stiffness / mass)
  const zeta = damping / (2 * Math.sqrt(stiffness * mass))
  const position = (t: number) => {
    if (zeta < 1) {
      const wd = w0 * Math.sqrt(1 - zeta * zeta)
      return 1 - Math.exp(-zeta * w0 * t) * (Math.cos(wd * t) + ((zeta * w0) / wd) * Math.sin(wd * t))
    }
    // Critically damped or slower: no overshoot.
    return 1 - Math.exp(-w0 * t) * (1 + w0 * t)
  }

  // Seconds until the envelope stays inside 0.5 %.
  const decay = zeta < 1 ? zeta * w0 : w0 / 2
  const seconds = Math.log(200) / decay
  const values = Array.from({ length: points + 1 }, (_, i) =>
    i === points ? 1 : Math.round(position((seconds * i) / points) * 1000) / 1000,
  )
  return { easing: `linear(${values.join(', ')})`, duration: Math.round(seconds * 1000) }
}

/** MOTION.md's `easeOutQuint`, the `gentle` curve the camera flies on. */
export const easeOutQuint = (t: number) => 1 - (1 - t) ** 5
