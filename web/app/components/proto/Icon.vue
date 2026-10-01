<script setup lang="ts">
// One monochrome rounded-line set for the whole playground, 24 px grid,
// 1.6 stroke, currentColor. No emoji, no second icon style (DESIGN.md §5).
const props = withDefaults(defineProps<{ name: keyof typeof shapes; size?: number; stroke?: number }>(), {
  size: 24,
  stroke: 1.6,
})

const shapes = {
  map: '<path d="M9 4 3.5 6.2v13.3L9 17.3l6 2.5 5.5-2.3V4.2L15 6.5 9 4Z"/><path d="M9 4v13.3M15 6.5v13.3"/>',
  inbox:
    '<path d="M3.5 13.5h4l1.4 2.6h6.2l1.4-2.6h4"/><path d="M6.2 5.5h11.6l2.7 8v3.6a2 2 0 0 1-2 2H5.5a2 2 0 0 1-2-2v-3.6l2.7-8Z"/>',
  person:
    '<circle cx="12" cy="8.2" r="3.7"/><path d="M4.8 20c1.3-3.6 3.9-5.4 7.2-5.4s5.9 1.8 7.2 5.4"/>',
  chevronLeft: '<path d="m14.5 5-7 7 7 7"/>',
  chevronRight: '<path d="m9.5 5 7 7-7 7"/>',
  chevronDown: '<path d="m5 9.5 7 7 7-7"/>',
  phone:
    '<path d="M6.6 4h2.9l1.2 3.4-1.9 1.3a12.2 12.2 0 0 0 5.5 5.5l1.3-1.9 3.4 1.2v2.9a1.7 1.7 0 0 1-1.8 1.7A14.6 14.6 0 0 1 4.9 5.8 1.7 1.7 0 0 1 6.6 4Z"/>',
  copy:
    '<rect x="8.8" y="8.8" width="11.4" height="11.4" rx="2.6"/><path d="M15.2 6.4V5.6a2 2 0 0 0-2-2H5.8a2 2 0 0 0-2 2v7.6a2 2 0 0 0 2 2h.8"/>',
  send: '<path d="m4.4 12 15.2-7.1-7.1 15.2-2.1-6-6-2.1Z"/>',
  plus: '<path d="M12 5.2v13.6M5.2 12h13.6"/>',
  check: '<path d="m5.2 12.6 4.6 4.6L18.8 7"/>',
  close: '<path d="m6.2 6.2 11.6 11.6M17.8 6.2 6.2 17.8"/>',
  camera:
    '<path d="M4.2 8.6h2.9l1.5-2.6h6.8l1.5 2.6h2.9a1.6 1.6 0 0 1 1.6 1.6v7.6a1.6 1.6 0 0 1-1.6 1.6H4.2a1.6 1.6 0 0 1-1.6-1.6v-7.6a1.6 1.6 0 0 1 1.6-1.6Z"/><circle cx="12" cy="13.8" r="3.4"/>',
  gear:
    '<circle cx="12" cy="12" r="3.2"/><path d="M19.4 12c0-.5 0-.9-.1-1.3l1.9-1.4-1.9-3.3-2.2 1a7.5 7.5 0 0 0-2.3-1.3L14.4 3.4H9.6l-.4 2.3a7.5 7.5 0 0 0-2.3 1.3l-2.2-1-1.9 3.3 1.9 1.4a7.7 7.7 0 0 0 0 2.6l-1.9 1.4 1.9 3.3 2.2-1c.7.6 1.4 1 2.3 1.3l.4 2.3h4.8l.4-2.3c.9-.3 1.6-.7 2.3-1.3l2.2 1 1.9-3.3-1.9-1.4c.1-.4.1-.8.1-1.3Z"/>',
  bell:
    '<path d="M12 3.6a5.4 5.4 0 0 0-5.4 5.4c0 4-1.6 5.6-1.6 5.6h14s-1.6-1.6-1.6-5.6A5.4 5.4 0 0 0 12 3.6Z"/><path d="M10.2 17.8a2 2 0 0 0 3.6 0"/>',
  locate:
    '<circle cx="12" cy="12" r="4"/><path d="M12 3v2.4M12 18.6V21M21 12h-2.4M5.4 12H3"/>',
  heart: '<path d="M12 19.8c-1.3-.9-7.2-4.9-7.2-9.3A4 4 0 0 1 12 7.9a4 4 0 0 1 7.2 2.6c0 4.4-5.9 8.4-7.2 9.3Z"/>',
  pencil: '<path d="M4.4 19.6h3.1L19.2 7.9a2.2 2.2 0 0 0-3.1-3.1L4.4 16.5v3.1Z"/>',
  shield: '<path d="M12 3.4 5.2 6v5.4c0 4.2 2.8 7.5 6.8 8.9 4-1.4 6.8-4.7 6.8-8.9V6L12 3.4Z"/>',
  book: '<path d="M4.6 5.6a2.1 2.1 0 0 1 2.1-2.1h12.7v15H6.7a2.1 2.1 0 0 0-2.1 2.1V5.6Z"/><path d="M4.6 18.4h14.8"/>',
  search: '<circle cx="11" cy="11" r="6.2"/><path d="m15.8 15.8 4.2 4.2"/>',
  lock: '<rect x="4.6" y="10.4" width="14.8" height="9.8" rx="2.6"/><path d="M8.2 10.4V7.8a3.8 3.8 0 0 1 7.6 0v2.6"/>',
  more: '<circle cx="5.6" cy="12" r="1.3" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none"/><circle cx="18.4" cy="12" r="1.3" fill="currentColor" stroke="none"/>',
  arrowRight: '<path d="M4.5 12h14M13 6.5l5.5 5.5-5.5 5.5"/>',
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
