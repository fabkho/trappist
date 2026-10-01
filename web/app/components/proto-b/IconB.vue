<script setup lang="ts">
/** One rounded-line icon set for the B playground, 24 px grid, currentColor. */
const props = withDefaults(defineProps<{ name: keyof typeof shapes; size?: number; stroke?: number }>(), {
  size: 24,
  stroke: 1.6,
})

const shapes = {
  map: '<path d="M9 4 3.5 6.2v13.3L9 17.3l6 2.5 5.5-2.3V4.2L15 6.5 9 4Z"/><path d="M9 4v13.3M15 6.5v13.3"/>',
  inbox:
    '<path d="M3.5 13.5h4l1.4 2.6h6.2l1.4-2.6h4"/><path d="M6.2 5.5h11.6l2.7 8v3.6a2 2 0 0 1-2 2H5.5a2 2 0 0 1-2-2v-3.6l2.7-8Z"/>',
  person: '<circle cx="12" cy="8.2" r="3.7"/><path d="M4.8 20c1.3-3.6 3.9-5.4 7.2-5.4s5.9 1.8 7.2 5.4"/>',
  chevronLeft: '<path d="m14.5 5-7 7 7 7"/>',
  chevronRight: '<path d="m9.5 5 7 7-7 7"/>',
  chevronDown: '<path d="m5 9.5 7 7 7-7"/>',
  close: '<path d="m6.2 6.2 11.6 11.6M17.8 6.2 6.2 17.8"/>',
  search: '<circle cx="11" cy="11" r="6.2"/><path d="m15.8 15.8 4.2 4.2"/>',
  locate: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2.4M12 18.6V21M21 12h-2.4M5.4 12H3"/>',
  layers: '<path d="m12 3.6 8.4 4.3L12 12.2 3.6 7.9 12 3.6Z"/><path d="m4.4 12.4 7.6 3.9 7.6-3.9M4.4 16.6l7.6 3.9 7.6-3.9"/>',
  heart: '<path d="M12 19.8c-1.3-.9-7.2-4.9-7.2-9.3A4 4 0 0 1 12 7.9a4 4 0 0 1 7.2 2.6c0 4.4-5.9 8.4-7.2 9.3Z"/>',
  book: '<path d="M4.6 5.6a2.1 2.1 0 0 1 2.1-2.1h12.7v15H6.7a2.1 2.1 0 0 0-2.1 2.1V5.6Z"/><path d="M4.6 18.4h14.8"/>',
  mail: '<rect x="3.2" y="5.4" width="17.6" height="13.2" rx="2.4"/><path d="m3.6 7 8.4 6 8.4-6"/>',
  feather:
    '<path d="M19.6 4.4c-7 0-12.2 3.4-12.2 9.2 0 1.7.5 3 .5 3S12 15 14.4 12M4.4 19.6 11 13"/>',
  send: '<path d="m4.4 12 15.2-7.1-7.1 15.2-2.1-6-6-2.1Z"/>',
  sparkle: '<path d="M12 3.4c.9 4.6 2.1 5.8 6.6 6.6-4.5.8-5.7 2-6.6 6.6-.9-4.6-2.1-5.8-6.6-6.6 4.5-.8 5.7-2 6.6-6.6Z"/><path d="M18.4 15.8c.4 2 .9 2.5 2.9 2.9-2 .4-2.5.9-2.9 2.9-.4-2-.9-2.5-2.9-2.9 2-.4 2.5-.9 2.9-2.9Z"/>',
  orbit: '<circle cx="12" cy="12" r="4.2"/><ellipse cx="12" cy="12" rx="9.6" ry="4.6" transform="rotate(-28 12 12)"/>',
  signal: '<path d="M5.4 15.8a7 7 0 0 1 0-9.6M9 13.6a3.4 3.4 0 0 1 0-5.2"/><circle cx="12.6" cy="11" r="1.6" fill="currentColor" stroke="none"/><path d="m13.8 12.4 5.4 7.2"/>',
  bookmark: '<path d="M6.4 3.8h11.2v16.4L12 16.4l-5.6 3.8V3.8Z"/>',
  check: '<path d="m5.2 12.6 4.6 4.6L18.8 7"/>',
  plus: '<path d="M12 5.2v13.6M5.2 12h13.6"/>',
  more: '<circle cx="5.6" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="18.4" cy="12" r="1.4" fill="currentColor" stroke="none"/>',
  stamp: '<path d="M9 10.2V7.4a3 3 0 0 1 6 0v2.8"/><rect x="5.4" y="10.2" width="13.2" height="4.2" rx="1.4"/><path d="M4.4 20.2h15.2"/>',
} as const
</script>

<template>
  <svg
    :width="props.size"
    :height="props.size"
    viewBox="0 0 24 24"
    fill="none"
    :stroke-width="props.stroke"
    stroke="currentColor"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    v-html="shapes[props.name]"
  />
</template>
