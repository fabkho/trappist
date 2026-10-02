import { inject, type Component, type InjectionKey, type Ref } from 'vue'

/**
 * Dev-only prototype: ten ideas for the wizard's "Weiter" button
 * (`/prototype/weiter`). Shared settings, the phases a tap runs through and a
 * few motion helpers. The `-` prefix keeps Nuxt from scanning this file as a
 * component.
 */

/** The global control bar, shared by every phone. */
export interface ProtoSettings {
  /** Reduce Motion, toggled by hand (starts from the system setting). */
  calm: Ref<boolean>
  /** 0.5–2; every duration is divided by it, the simulated save included. */
  speed: Ref<number>
  /** The save takes ≈2 s instead of ≈600 ms. */
  slow: Ref<boolean>
  /** Every save fails, to see the recovery. */
  fail: Ref<boolean>
}

export const PROTO_SETTINGS: InjectionKey<ProtoSettings> = Symbol('proto-weiter')

export function useProtoSettings(): ProtoSettings {
  const settings = inject(PROTO_SETTINGS)
  if (!settings) throw new Error('proto-weiter: settings not provided')
  return settings
}

/**
 * What a tap runs through. `pressed` is separate (the finger is down);
 * `saving` the simulated request; `success` the moment between a saved step and
 * the slide; `advancing` the slide itself; `arrived` the new step settling;
 * `error` the refused save until the button is ready again.
 */
export type Phase = 'idle' | 'saving' | 'success' | 'advancing' | 'arrived' | 'error'

/** Props every button variant receives from the phone. */
export interface WeiterProps {
  phase: Phase
  pressed: boolean
  label: string
  /** Where the finger landed, in px from the button's top left corner. */
  tap: { x: number; y: number } | null
  /** Where the button sits in the phone screen, for effects that leave it. */
  origin: { x: number; y: number; width: number; height: number } | null
  calm: boolean
  /** Time factor: 1 / speed. Multiply every duration by it. */
  k: number
}

/** How the step content changes. */
export type StepTransition = 'slide' | 'pull' | 'turn' | 'lift'

export interface Variant {
  id: string
  name: string
  idea: string
  button: Component
  transition: StepTransition
  /** How long `success` is held before the slide starts (ms at 1×). */
  successHold: number
  /** How long `arrived` is held before the button is idle again. */
  arriveHold: number
  /** How long `error` is held before the button can be tapped again. */
  errorHold: number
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

/** MOTION.md "Shake": translateX ±6 px × 3 over 300 ms. Skipped when calm. */
export function shake(el: HTMLElement | null | undefined, k: number, calm: boolean) {
  if (!el || calm) return
  el.animate(
    [
      { transform: 'translateX(0)' },
      { transform: 'translateX(-6px)' },
      { transform: 'translateX(6px)' },
      { transform: 'translateX(-6px)' },
      { transform: 'translateX(6px)' },
      { transform: 'translateX(-3px)' },
      { transform: 'translateX(0)' },
    ],
    { duration: 300 * k, easing: 'ease-out' },
  )
}

/** WAAPI with the speed factor applied; holds its end state. */
export function play(
  el: Element | null | undefined,
  keyframes: Keyframe[],
  ms: number,
  k: number,
  options: { easing?: string; delay?: number; iterations?: number } = {},
): Animation | undefined {
  if (!el) return
  return el.animate(keyframes, {
    duration: ms * k,
    easing: options.easing ?? EASE.outCubic,
    delay: (options.delay ?? 0) * k,
    iterations: options.iterations ?? 1,
    fill: 'both',
  })
}

/** The current computed value of a property, as the start of the next animation. */
export function now(el: Element | null | undefined, property: 'transform' | 'opacity' | 'clipPath') {
  if (!el) return undefined
  const style = getComputedStyle(el)
  return property === 'clipPath' ? style.clipPath : style[property]
}

/**
 * Back to the resting state: drops every script animation under `root` (CSS
 * animations and transitions stay). Each variant's resting look is its plain
 * CSS, so this is how `idle` starts clean, also after a reset mid-sequence.
 */
export function settle(root: Element | null | undefined) {
  if (!root) return
  for (const animation of root.getAnimations({ subtree: true })) {
    if ('animationName' in animation || 'transitionProperty' in animation) continue
    animation.cancel()
  }
}
