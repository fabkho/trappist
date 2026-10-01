<script setup lang="ts">
import { useBrief } from './stil'

// docs/DESIGN.md §6: pill, surfaceLow at rest, accentSoft when selected, label text.
// 44 px tall so it is also a touch target.
// Briefpapier: die Outline-Pillen der Messe-Karte — Haarlinie statt Fläche,
// gewählt = gefülltes accentSoft, kompakter gesetzt wie die Verlagsnamen.
withDefaults(defineProps<{ selected?: boolean; floating?: boolean }>(), { selected: false, floating: false })

const brief = useBrief()
</script>

<template>
  <span
    v-if="!brief"
    class="inline-flex h-11 shrink-0 items-center rounded-pill px-md text-label font-medium whitespace-nowrap"
    :class="[
      selected ? 'bg-accent-soft text-on-accent-soft' : 'bg-surface-low text-ink-muted',
      floating && !selected ? 'bg-surface-lowest shadow-card' : '',
      floating ? 'shadow-card' : '',
    ]"
  >
    <slot />
  </span>

  <span
    v-else
    class="inline-flex h-[38px] shrink-0 items-center rounded-pill border px-[14px] text-label font-medium whitespace-nowrap"
    :class="[
      selected
        ? 'border-accent bg-accent-soft text-on-accent-soft'
        : 'border-outline bg-surface-lowest text-ink',
      floating ? 'shadow-card' : '',
    ]"
  >
    <slot />
  </span>
</template>
