import { springEasing } from './drop'

/**
 * The map's motion tokens as the page resolved them (docs/MOTION.md, from
 * `design/tokens.json`): the camera flies on `gentle`, markers drop on
 * `spring.avatar`, staggered by `stagger`. Reduce Motion turns `gentle` into
 * `standard` and drops the springs and the stagger.
 */
export type MapMotion = {
  reduced: boolean
  /** Camera moves (ms). */
  fly: number
  standard: number
  step: number
  spring: { easing: string; duration: number }
}

const ms = (value: string) => Number.parseFloat(value) || 0

export function readMotion(element: Element): MapMotion {
  const css = getComputedStyle(element)
  const token = (name: string) => css.getPropertyValue(name).trim()
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const standard = ms(token('--duration-standard'))
  const spring = springEasing(ms(token('--spring-avatar-stiffness')), ms(token('--spring-avatar-damping')))
  return {
    reduced,
    fly: reduced ? standard : ms(token('--duration-gentle')),
    standard,
    step: reduced ? 0 : ms(token('--duration-stagger-step')),
    // Browsers without CSS `linear()` get the nearest thing that still decelerates.
    spring: CSS.supports('transition-timing-function', spring.easing) ? spring : { ...spring, easing: 'ease-out' },
  }
}
