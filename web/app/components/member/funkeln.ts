/**
 * "Funkeln", the connect button's motion (docs/MOTION.md), ported from the
 * prototype the owner chose (option 4 of `/prototype/verbinden`). The accent of
 * the pill is a disc larger than the pill: scaled to 0 it has run into one
 * point, scaled to 1 it covers the pill again from wherever it is centred. The
 * label rolls; the ink leaves the pill as a few ✦ that rise, slow and go out.
 *
 * Framework-light: the timings, the sparks and a small WAAPI helper. Every look
 * after a state's resting one is held by a script animation (`fill: both`) until
 * the run is over, then everything is cancelled and the resting CSS (which is
 * the same look) takes over. A new animation on a property starts from wherever
 * the one before it had got to, which is how a refused request turns back in
 * mid-flight without a jump.
 */

// docs/MOTION.md tokens, for WAAPI (CSS reads the same values from the theme).
export const DURATION = { quick: 150, standard: 280, gentle: 450, exit: 200 } as const
export const EASE = {
  /** easeOut — press feedback, crossfades in. */
  out: 'cubic-bezier(0, 0, 0.58, 1)',
  /** easeOutCubic — `standard`. */
  outCubic: 'cubic-bezier(0.33, 1, 0.68, 1)',
  /** easeOutQuint — `gentle`. */
  outQuint: 'cubic-bezier(0.22, 1, 0.36, 1)',
  /** easeIn — `exit`. */
  in: 'cubic-bezier(0.32, 0, 0.67, 0)',
} as const

/** The ink running into the finger. */
export const DRAIN_MS = 640
/** How far a label rolls, px. */
export const ROLL = 18
/** The sparks of a request: their flight, the delay after the tap, the stagger between them. */
export const BURST_MS = 1300
export const BURST_DELAY = 140
export const SPARK_STAGGER = 45
/** Her yes: the pill fills, a moment later three small sparks rise off it. */
export const ANSWER_MS = 1100
export const ANSWER_DELAY = 160

export interface Spark {
  /** Direction in degrees: 0 is right, −90 straight up. */
  angle: number
  distance: number
  size: number
  turn: number
  /** `accentSoft` instead of `accent`. */
  soft?: boolean
}

/** A request: upwards, fanned, each a little further and later than the one before. */
export const BURST: Spark[] = [
  { angle: -96, distance: 124, size: 18, turn: -24 },
  { angle: -128, distance: 96, size: 14, turn: 30 },
  { angle: -62, distance: 100, size: 15, turn: -32 },
  { angle: -154, distance: 70, size: 12, turn: 26, soft: true },
  { angle: -30, distance: 76, size: 12, turn: 36, soft: true },
  { angle: -172, distance: 104, size: 10, turn: -20 },
  { angle: -10, distance: 108, size: 10, turn: 22 },
]
/** Her yes (or hers, accepted): three, small. */
export const ANSWER: Spark[] = [
  { angle: -90, distance: 58, size: 14, turn: 24 },
  { angle: -130, distance: 50, size: 10, turn: -30 },
  { angle: -50, distance: 52, size: 11, turn: 30 },
]

/** The two animations of one spark: its flight (outer) and its glint (inner). */
export function sparkFrames(spark: Spark, x: number, y: number) {
  const rad = (spark.angle * Math.PI) / 180
  const dx = Math.cos(rad) * spark.distance
  const dy = Math.sin(rad) * spark.distance
  return {
    flight: [
      { transform: `translate(${x}px, ${y}px)` },
      { transform: `translate(${x + dx}px, ${y + dy}px)`, offset: 0.7 },
      { transform: `translate(${x + dx}px, ${y + dy - 8}px)` },
    ],
    glint: [
      { opacity: 0, transform: 'scale(0.3) rotate(0deg)' },
      { opacity: 1, transform: `scale(1) rotate(${spark.turn * 0.5}deg)`, offset: 0.18 },
      { opacity: 1, transform: `scale(0.9) rotate(${spark.turn * 0.8}deg)`, offset: 0.55 },
      { opacity: 0, transform: `scale(0.6) rotate(${spark.turn}deg)` },
    ],
  }
}

/** The disc centred on a point in the pill (px from its middle), at a scale. */
export const discAt = (dx: number, dy: number, scale: number) => ({
  // Never quite 0: a singular matrix cannot be interpolated and would jump.
  transform: `translate(${dx}px, ${dy}px) scale(${Math.max(scale, 0.001)})`,
})

type Frame = Record<string, string | number>
const META = new Set(['offset', 'computedOffset', 'easing', 'composite'])

function keysOf(animation: Animation): string[] {
  const effect = animation.effect as KeyframeEffect | null
  if (!effect) return []
  return [...new Set(effect.getKeyframes().flatMap((frame) => Object.keys(frame).filter((key) => !META.has(key))))]
}

function read(el: Element, keys: string[]): Frame {
  const style = getComputedStyle(el) as unknown as Record<string, string>
  return Object.fromEntries(keys.map((key) => [key, style[key] ?? '']))
}

export interface MotionOptions {
  easing?: string
  delay?: number
}

/** The pill's animations: each holds its end until `clear()` hands back to the resting CSS. */
export function createMotion() {
  const live = new Set<Animation>()

  /** Ends the animations on `el` that touch `keys`, holding whatever else they moved. */
  function release(el: Element, keys: string[]) {
    for (const animation of el.getAnimations()) {
      if (!live.has(animation)) continue
      const own = keysOf(animation)
      if (!own.some((key) => keys.includes(key))) continue
      const rest = own.filter((key) => !keys.includes(key))
      const held = rest.length ? read(el, rest) : null
      animation.cancel()
      live.delete(animation)
      if (held) hold(el, held)
    }
  }

  function hold(el: Element, frame: Frame) {
    live.add(el.animate([frame, frame], { duration: 0, fill: 'both' }))
  }

  function animate(el: Element | null | undefined, frames: Keyframe[], ms: number, options: MotionOptions = {}) {
    if (!el) return
    const keys = [...new Set(frames.flatMap((frame) => Object.keys(frame).filter((key) => !META.has(key))))]
    release(el, keys)
    const animation = el.animate(frames, {
      duration: ms,
      easing: options.easing ?? EASE.outCubic,
      delay: options.delay ?? 0,
      fill: 'both',
    })
    live.add(animation)
    return animation
  }

  /** From wherever `el` is now to `frame`. */
  function to(el: Element | null | undefined, frame: Frame, ms: number, options: MotionOptions = {}) {
    if (!el) return
    return animate(el, [read(el, Object.keys(frame)), frame], ms, options)
  }

  /** Puts `el` somewhere at once. */
  function set(el: Element | null | undefined, frame: Frame) {
    if (!el) return
    release(el, Object.keys(frame))
    hold(el, frame)
  }

  /** Resolves when everything running now has played out (or was cancelled). */
  function settled() {
    return Promise.all([...live].map((animation) => animation.finished.catch(() => undefined)))
  }

  /** Back to the resting CSS. */
  function clear() {
    for (const animation of live) animation.cancel()
    live.clear()
  }

  return { animate, to, set, settled, clear }
}

export type Motion = ReturnType<typeof createMotion>
