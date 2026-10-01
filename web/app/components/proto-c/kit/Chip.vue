<script setup lang="ts">
import { useMotifs } from '../variants'

/**
 * docs/DESIGN.md §6: pill, surfaceLow at rest, accentSoft when selected.
 * V2 draws the flyer's outline pills instead — hairline at rest, filled
 * accentSoft with an accent hairline when selected.
 */
withDefaults(defineProps<{ selected?: boolean; floating?: boolean }>(), {
  selected: false,
  floating: false,
})

const motifs = useMotifs()
</script>

<template>
  <span
    v-if="!motifs.outlinedChips"
    class="inline-flex h-11 shrink-0 items-center rounded-pill px-md font-sans text-label font-medium whitespace-nowrap"
    :class="[
      selected ? 'bg-accent-soft text-on-accent-soft' : 'bg-surface-low text-ink-muted',
      floating ? 'shadow-card' : '',
      floating && !selected ? 'bg-surface-lowest' : '',
    ]"
  >
    <slot />
  </span>

  <span
    v-else
    class="inline-flex h-[38px] shrink-0 items-center rounded-pill border px-[14px] font-sans text-label font-medium whitespace-nowrap"
    :class="[
      selected ? 'border-accent bg-accent-soft text-on-accent-soft' : 'border-outline bg-surface-lowest text-ink',
      floating ? 'shadow-card' : '',
    ]"
  >
    <slot />
  </span>
</template>
