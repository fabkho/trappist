<script setup lang="ts">
// docs/DESIGN.md §6: pill, surfaceLow at rest, accentSoft when selected, label text.
// 44 px tall so it is also a touch target.
withDefaults(defineProps<{ selected?: boolean; floating?: boolean }>(), { selected: false, floating: false })
</script>

<template>
  <span
    class="inline-flex h-11 shrink-0 items-center rounded-pill px-md text-label font-medium whitespace-nowrap"
    :class="[
      selected ? 'bg-accent-soft text-on-accent-soft' : 'bg-surface-low text-ink-muted',
      floating && !selected ? 'bg-surface-lowest shadow-card' : '',
      floating ? 'shadow-card' : '',
    ]"
  >
    <slot />
  </span>
</template>
