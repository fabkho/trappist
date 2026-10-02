<script setup lang="ts">
// docs/DESIGN.md §6: pill, surfaceLow at rest, accentSoft when selected.
// Single- and multi-select look identical. `floating` is the filter chip that
// sits over the map and needs its own ground.
withDefaults(defineProps<{ selected?: boolean; floating?: boolean }>(), {
  selected: false,
  floating: false,
})
</script>

<template>
  <span
    class="inline-flex h-(--size-touch) shrink-0 items-center rounded-pill px-md text-label font-medium whitespace-nowrap"
    :class="[
      selected ? 'bg-accent-soft text-on-accent-soft' : 'bg-surface-low text-ink-muted',
      floating ? 'shadow-chrome' : '',
      floating && !selected ? 'bg-surface-lowest' : '',
    ]"
  >
    <slot />
  </span>
</template>
