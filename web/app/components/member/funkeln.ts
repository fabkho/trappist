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

import { parseDuration } from '#layers/ui/app/utils/motion'

/**
 * Funkeln's tokens (docs/MOTION.md, Exceptions, Funkeln): Libellus' `quick`,
 * `standard` and `exit` with their curves for the crossfades, and the named
 * exception's own durations and curves (`expressive.*` in design/tokens.json).
 * Read from the page at each run, so the script carries no duration of its own.
 */
export function funkelnTokens(root: Element = document.documentElement) {
  const css = getComputedStyle(root)
  const value = (name: string) => css.getPropertyValue(name).trim()
  const ms = (name: string) => parseDuration(value(name))
  const curve = (name: string) => value(name) || 'linear'
  return {
    quick: ms('--duration-quick'),
    standard: ms('--duration-standard'),
    exit: ms('--duration-exit'),
    easeStandard: curve('--ease-standard'),
    easeExit: curve('--ease-exit'),
    /** The ink running into the finger (Verbinden). */
    drain: ms('--expressive-drain'),
    /** The ink growing to cover the pill (a yes). */
    fill: ms('--expressive-fill'),
    /** The ink coming back from the middle (taken back). */
    takeBack: ms('--expressive-take-back'),
    /** The ink coming back from where it went (refused). */
    refuse: ms('--expressive-refuse'),
    /** A label rolling in (one rolls out over `standard`). */
    rollIn: ms('--expressive-roll-in'),
    sparks: ms('--expressive-sparks'),
    sparksDelay: ms('--expressive-sparks-delay'),
    sparkStagger: ms('--expressive-spark-stagger'),
    answerSparks: ms('--expressive-answer-sparks'),
    answerDelay: ms('--expressive-answer-delay'),
    /** A ✦ rising, a label rolling in (easeOutQuint). */
    flight: curve('--expressive-flight'),
    /** The ink, a label rolling out, a ✦ glinting (easeOutCubic). */
    glint: curve('--expressive-glint'),
  }
}

export type FunkelnTokens = ReturnType<typeof funkelnTokens>

/**
 * The choreography's offsets within the exception, in ms after the tap: when
 * the new label starts rolling in, per change, and when the ink starts coming
 * back on a take-back. The motion's shape, written down once here and in
 * docs/MOTION.md, not values of their own anywhere else.
 */
export const CUE = {
  /** Verbinden → Angefragt: "Angefragt" rolls in once "Verbinden" is on its way out. */
  requested: 200,
  /** Refused: "Verbinden" comes back. */
  refused: 120,
  /** Taken back: the ink starts filling, then "Verbinden" rolls in. */
  takeBackInk: 80,
  takenBack: 160,
  /** A yes: "Nachricht" rolls in. */
  connected: 180,
  /** The crossfade of Reduce Motion: the new label a moment after the old one starts going. */
  crossfade: 60,
} as const

/** How far a label rolls, px. */
export const ROLL = 18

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
      easing: options.easing ?? 'linear',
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
