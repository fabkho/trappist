<script setup lang="ts">
// The few line icons the wizard needs, from the prototype's one monochrome set
// (docs/DESIGN.md §5: 24 pt, regular weight, no second style). Decorative: the
// control that carries one names itself.
const paths = {
  chevronLeft: '<path d="m14.5 5-7 7 7 7"/>',
  chevronRight: '<path d="m9.5 5 7 7-7 7"/>',
  camera:
    '<path d="M4.2 8.6h2.9l1.5-2.6h6.8l1.5 2.6h2.9a1.6 1.6 0 0 1 1.6 1.6v7.6a1.6 1.6 0 0 1-1.6 1.6H4.2a1.6 1.6 0 0 1-1.6-1.6v-7.6a1.6 1.6 0 0 1 1.6-1.6Z"/><circle cx="12" cy="13.8" r="3.4"/>',
  locate: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2.4M12 18.6V21M21 12h-2.4M5.4 12H3"/>',
  search: '<circle cx="11" cy="11" r="6.2"/><path d="m15.8 15.8 4.2 4.2"/>',
  check: '<path d="m5.2 12.6 4.6 4.6L18.8 7"/>',
  minus: '<path d="M5.2 12h13.6"/>',
  plus: '<path d="M12 5.2v13.6M5.2 12h13.6"/>',
  book: '<path d="M6 4.6h10.6a1.4 1.4 0 0 1 1.4 1.4v13.4H7.6A1.6 1.6 0 0 1 6 17.8V4.6Z"/><path d="M6 17.8a1.6 1.6 0 0 1 1.6-1.6H18"/>',
} as const

withDefaults(
  defineProps<{
    name:
      'chevronLeft' | 'chevronRight' | 'camera' | 'locate' | 'search' | 'check' | 'minus' | 'plus' | 'book'
    size?: number
    stroke?: number
  }>(),
  { size: 24, stroke: 1.5 },
)
</script>

<template>
  <svg
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    :stroke-width="stroke"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    class="shrink-0"
    v-html="paths[name]"
  />
</template>
