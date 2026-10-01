/**
 * The "Stil" axis of the playground: `standard` is the language of
 * `docs/DESIGN.md`, `briefpapier` is the language of the Bookretreats flyer
 * (dashed cards, outlined pills, callouts with an accent bar, sparkle bullets,
 * a bow ornament, pinstripes).
 *
 * The page provides the active combination once; every screen and component
 * below it reads it with `useBrief()` / `useStilClasses()`. Purely visual
 * variants that need no markup change can also hang off the
 * `data-stil="briefpapier"` attribute on the wrapper.
 */
import type { ComputedRef, InjectionKey, Ref } from 'vue'
import { computed, inject } from 'vue'

export interface StilState {
  /** The flyer language is active. */
  brief: boolean
  /** The Überschriften axis is on "Serif" — only then may headings go italic. */
  serifHeadings: boolean
}

export const stilKey: InjectionKey<Ref<StilState> | ComputedRef<StilState>> = Symbol('proto-stil')

const fallback: StilState = { brief: false, serifHeadings: true }

export function useStil(): ComputedRef<StilState> {
  const state = inject(stilKey, undefined)
  return computed(() => state?.value ?? fallback)
}

/** True when the flyer language is active. */
export function useBrief(): ComputedRef<boolean> {
  const state = useStil()
  return computed(() => state.value.brief)
}

/**
 * The handful of class strings that differ between the two languages. Keeping
 * them here means a screen reads `card` instead of repeating the ternary.
 */
export function useStilClasses() {
  const state = useStil()
  const brief = computed(() => state.value.brief)
  return {
    brief,
    /** Resting card: hairline + shadow, or the flyer's dashed outline. */
    card: computed(() =>
      brief.value
        ? 'rounded-lg border border-dashed border-outline bg-surface-lowest'
        : 'rounded-lg border-[0.5px] border-outline/40 bg-surface-lowest shadow-card',
    ),
    /** Names, screen titles and headings — italic only where a serif carries it. */
    heading: computed(() =>
      brief.value && state.value.serifHeadings ? 'font-serif italic' : 'font-serif',
    ),
  }
}
