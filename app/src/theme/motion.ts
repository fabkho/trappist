/**
 * Motion tokens — "Settling paper". See docs/MOTION.md.
 * The only source of durations/springs; no inline numbers in components.
 */
import { Easing, type WithSpringConfig, type WithTimingConfig } from 'react-native-reanimated'

export const duration = { quick: 150, standard: 280, gentle: 450, exit: 200, ambient: 2400 } as const

export const easing = {
  out: Easing.out(Easing.ease),
  outCubic: Easing.out(Easing.cubic),
  outQuint: Easing.out(Easing.poly(5)),
  in: Easing.in(Easing.ease),
  inOut: Easing.inOut(Easing.ease),
} as const

export const timing = {
  quick:    { duration: duration.quick,    easing: easing.out }      satisfies WithTimingConfig,
  standard: { duration: duration.standard, easing: easing.outCubic } satisfies WithTimingConfig,
  gentle:   { duration: duration.gentle,   easing: easing.outQuint } satisfies WithTimingConfig,
  exit:     { duration: duration.exit,     easing: easing.in }       satisfies WithTimingConfig,
  ambient:  { duration: duration.ambient,  easing: easing.inOut }    satisfies WithTimingConfig,
} as const

export const spring = {
  /** The only overshoot in the app — avatars, markers, badges. */
  avatar: { stiffness: 400, damping: 22, mass: 1 } satisfies WithSpringConfig,
  /** Bottom-sheet drag release. No overshoot. */
  sheet:  { stiffness: 300, damping: 30, mass: 1 } satisfies WithSpringConfig,
} as const

export const stagger = { step: 40, max: 8 } as const

/** Named moves (scale / offset constants referenced by the vocabulary). */
export const move = {
  press: { scale: 0.97, overlay: 0.08 },
  pop: { scale: 1.08 },
  drop: { translateY: -12 },
  slideThrough: { offset: 24 },
  breathe: { scale: 1.03 },
  arrive: { translateY: 8, scale: 0.96 },
  count: { scale: 0.8 },
  shake: { amplitude: 6, cycles: 3, total: 300 },
} as const
