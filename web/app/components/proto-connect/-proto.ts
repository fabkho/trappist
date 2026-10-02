import { inject, onBeforeUnmount, type Component, type InjectionKey, type Ref } from 'vue'
import { springEasing } from '~/components/map/drop'

/**
 * Dev-only prototype: five ideas for the profile sheet's connect button
 * (`/prototype/verbinden`). Shared settings, the states and cues a phone runs
 * through, and the motion helpers every option animates with. The `-` prefix
 * keeps Nuxt from scanning this file as a component.
 */

/** The global control bar, shared by every phone. */
export interface ProtoSettings {
  /** Reduce Motion, toggled by hand (starts from the system setting). */
  calm: Ref<boolean>
  /** 0.5–2; every duration is divided by it, the simulated request included. */
  speed: Ref<number>
  /** The request is refused (rate limit), to see the way back. */
  fail: Ref<boolean>
}

export const PROTO_SETTINGS: InjectionKey<ProtoSettings> = Symbol('proto-connect')

export function useProtoSettings(): ProtoSettings {
  const settings = inject(PROTO_SETTINGS)
  if (!settings) throw new Error('proto-connect: settings not provided')
  return settings
}

/** The connect area's states (MemberConnect.vue, without `incoming`). */
export type ConnectState = 'none' | 'requested' | 'withdraw' | 'connected'

/**
 * What just happened, told to the option once. `request` is the tap on
 * "Verbinden" (optimistic: the state is already `requested`), `sent` the server's
 * yes ≈650 ms later, `fail` its no (the state is `none` again). `ask`/`keep`/
 * `withdraw` are the way back, `accept` her side, `reset` the control row.
 */
export type CueKind = 'request' | 'sent' | 'fail' | 'ask' | 'keep' | 'withdraw' | 'accept' | 'reset'

export interface Cue {
  kind: CueKind
  /** Counts up with every cue, so the same kind twice is still a change. */
  n: number
}

export interface Box {
  x: number
  y: number
  width: number
  height: number
}

/** Where things are, in the phone screen's own pixels (393 × 852). */
export interface Geo {
  /** The pinned action area (its top edge is the hairline). */
  area: Box
  /** The 50-high button. */
  button: Box
  /** Her avatar in the sheet head: centre and radius. */
  avatar: { x: number; y: number; r: number }
  /** Where the finger landed; the button's centre for a keyboard or Vergleich tap. */
  tap: { x: number; y: number }
}

/** What the phone lends an option beyond its button. */
export interface Stage {
  /** Teleport target over the whole screen (above the sheet), for things that leave the button. */
  sky: string
  /** Teleport target behind her avatar, centred on it, for the head. */
  halo: string
  avatar: () => HTMLElement | null
  geo: () => Geo
  /** Screen pixels per CSS pixel of the phone (0.5 in Vergleich). */
  scale: () => number
}

/** Props every option receives from the phone. */
export interface OptionProps {
  state: ConnectState
  cue: Cue
  pressed: boolean
  calm: boolean
  /** Time factor: 1 / speed. Multiply every duration by it. */
  k: number
  stage: Stage
}

export interface ProtoOption {
  id: string
  name: string
  idea: string
  /** Where it bends docs/DESIGN.md, said out loud. */
  caveat?: string
  component: Component
}

// docs/MOTION.md tokens, for WAAPI (CSS reads the same values from the
// generated custom properties).
export const DURATION = { quick: 150, standard: 280, gentle: 450, exit: 200 } as const
export const EASE = {
  /** easeOut — press feedback. */
  out: 'cubic-bezier(0, 0, 0.58, 1)',
  /** easeOutCubic — `standard`. */
  outCubic: 'cubic-bezier(0.33, 1, 0.68, 1)',
  /** easeOutQuint — `gentle`. */
  outQuint: 'cubic-bezier(0.22, 1, 0.36, 1)',
  /** easeIn — `exit`, dismissals only. */
  in: 'cubic-bezier(0.32, 0, 0.67, 0)',
} as const

/** `spring.avatar` as a CSS easing; only avatars may use it. */
const spring = springEasing(400, 22)
export const SPRING = {
  duration: spring.duration,
  easing:
    typeof CSS !== 'undefined' && CSS.supports('transition-timing-function', spring.easing)
      ? spring.easing
      : EASE.outCubic,
}

/** The request's round trip, ms at 1×. */
export const SERVER_MS = 650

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
  /** ms at 1×. */
  delay?: number
  iterations?: number
}

/**
 * The animations of one option. Every look after the resting one (`none`) is
 * held by a script animation with `fill: both`, so `clear()` is a reset to the
 * resting CSS, wherever the option was. A new animation on a property replaces
 * the one before it, starting from where that one had got to — which is how a
 * refused request turns back in mid-flight without a jump.
 */
export function useMotion(k: () => number) {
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
    const animation = el.animate([frame, frame], { duration: 0, fill: 'both' })
    live.add(animation)
  }

  /** WAAPI with the speed factor; holds its end state. */
  function animate(el: Element | null | undefined, frames: Keyframe[], ms: number, options: MotionOptions = {}) {
    if (!el) return
    const keys = [...new Set(frames.flatMap((frame) => Object.keys(frame).filter((key) => !META.has(key))))]
    release(el, keys)
    const animation = el.animate(frames, {
      duration: Math.max(0, ms * k()),
      easing: options.easing ?? EASE.outCubic,
      delay: (options.delay ?? 0) * k(),
      iterations: options.iterations ?? 1,
      fill: 'both',
    })
    live.add(animation)
    return animation
  }

  /** From wherever `el` is now to `frame`. */
  function to(el: Element | null | undefined, frame: Frame, ms: number, options: MotionOptions = {}) {
    if (!el) return
    const from = read(el, Object.keys(frame))
    return animate(el, [from, frame], ms, options)
  }

  /** Puts `el` somewhere at once. */
  function set(el: Element | null | undefined, frame: Frame) {
    if (!el) return
    release(el, Object.keys(frame))
    hold(el, frame)
  }

  /** Back to the resting CSS: every script animation of this option ends. */
  function clear() {
    for (const animation of live) animation.cancel()
    live.clear()
  }

  onBeforeUnmount(clear)
  return { animate, to, set, clear }
}

export type Motion = ReturnType<typeof useMotion>

/**
 * The pill's plain crossfade (docs/MOTION.md "Crossfade"): the layers for each
 * state lie on top of each other and only their opacity changes — the calm
 * fallback of every option, and the bones most of them build on. Incoming over
 * `standard` ease-out, outgoing over `exit`.
 */
export interface PillLayers {
  accent: HTMLElement | null | undefined
  soft: HTMLElement | null | undefined
  none: HTMLElement | null | undefined
  requested: HTMLElement | null | undefined
  connected: HTMLElement | null | undefined
}

export function look(state: ConnectState) {
  const shown = state === 'withdraw' ? 'requested' : state
  return {
    accent: shown === 'requested' ? 0 : 1,
    soft: shown === 'requested' ? 1 : 0,
    none: shown === 'none' ? 1 : 0,
    requested: shown === 'requested' ? 1 : 0,
    connected: shown === 'connected' ? 1 : 0,
  }
}

export function crossfade(m: Motion, layers: PillLayers, state: ConnectState, delay = 0) {
  const target = look(state)
  for (const key of Object.keys(target) as (keyof PillLayers)[]) {
    const el = layers[key]
    if (!el) continue
    const now = Number(getComputedStyle(el).opacity)
    if (now === target[key]) continue
    const entering = target[key] > now
    m.to(el, { opacity: target[key] }, entering ? DURATION.standard : DURATION.exit, {
      easing: entering ? EASE.out : EASE.in,
      delay: entering ? delay + 60 : delay,
    })
  }
}

/** A position inside `parent`, in the phone's own pixels. */
export function within(el: Element | null | undefined, parent: Element | null | undefined, scale: number): Box {
  if (!el || !parent) return { x: 0, y: 0, width: 0, height: 0 }
  const a = el.getBoundingClientRect()
  const b = parent.getBoundingClientRect()
  return {
    x: (a.left - b.left) / scale,
    y: (a.top - b.top) / scale,
    width: a.width / scale,
    height: a.height / scale,
  }
}

/** A wait on the speed factor, for steps that must follow each other on one element. */
export function pause(ms: number, k: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms * k))
}

/**
 * docs/MOTION.md "Pop", on her face: up over a short ease-out, back down on
 * `spring.avatar` — the one overshoot a screen may have.
 */
export function pop(m: Motion, el: Element | null | undefined, amount = 0.06, delay = 0) {
  const up = 110
  const total = up + SPRING.duration
  return m.animate(
    el,
    [
      { transform: 'scale(1)', easing: EASE.out },
      { transform: `scale(${1 + amount})`, offset: up / total, easing: SPRING.easing },
      { transform: 'scale(1)' },
    ],
    total,
    { easing: 'linear', delay },
  )
}

/** docs/MOTION.md "Settle" for a label: up 6 px out of nothing, `gentle` easeOutQuint. */
export function settleIn(m: Motion, el: Element | null | undefined, delay = 0, from = 6) {
  return m.animate(
    el,
    [
      { opacity: 0, transform: `translateY(${from}px)` },
      { opacity: 1, transform: 'translateY(0)' },
    ],
    DURATION.gentle,
    { easing: EASE.outQuint, delay },
  )
}
