import { useReducedMotion } from 'react-native-reanimated'
import { duration, spring, timing } from '@/theme'

/**
 * Motion tokens adjusted for the user's Reduce Motion setting (docs/MOTION.md).
 * Scales/springs collapse to crossfades; `gentle` becomes `standard`.
 */
export function useMotion() {
  const reduced = useReducedMotion()
  return {
    reduced,
    timing: reduced ? { ...timing, gentle: timing.standard } : timing,
    duration: reduced ? { ...duration, gentle: duration.standard } : duration,
    spring: reduced ? { avatar: timing.standard, sheet: timing.standard } : spring,
    /** Multiply scale deltas by this (0 under Reduce Motion). */
    scale: reduced ? 0 : 1,
  }
}
