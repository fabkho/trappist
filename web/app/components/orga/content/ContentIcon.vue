<script setup lang="ts">
// The icons the Orga's content screens need beyond the shell's set, drawn in its
// style (docs/DESIGN.md §5: one monochrome rounded-line set, 24 grid,
// currentColor), out of the Orga prototype (`fabkho/proto-orga`, `OIcon`).
// Static strings of our own, never member input, hence `v-html`.
const props = withDefaults(
  defineProps<{ name: keyof typeof shapes; size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'; stroke?: number }>(),
  { size: 'md', stroke: 1.6 },
)

const shapes = {
  chevronLeft: '<path d="m14.5 5-7 7 7 7"/>',
  chevronRight: '<path d="m9.5 5 7 7-7 7"/>',
  people:
    '<circle cx="9.2" cy="8.6" r="3.3"/><path d="M3.4 19.4c1-3.1 3.2-4.7 5.8-4.7s4.8 1.6 5.8 4.7"/><path d="M15.2 5.6a3.2 3.2 0 0 1 0 6.1M17.2 14.9c1.6.6 2.7 2 3.4 4.3"/>',
  person: '<circle cx="12" cy="8.2" r="3.7"/><path d="M4.8 20c1.3-3.6 3.9-5.4 7.2-5.4s5.9 1.8 7.2 5.4"/>',
  cake:
    '<path d="M4.4 20.2h15.2M5.4 20.2v-6.6a2 2 0 0 1 2-2h9.2a2 2 0 0 1 2 2v6.6"/><path d="M5.4 15.6c1.3 1 2.5 1 3.8 0s2.5-1 3.8 0 2.5 1 3.8 0 1.5-.6 1.8-.4"/><path d="M12 11.6V8.4"/><path d="M12 6.2c-.9-.6-1.1-1.6-.3-2.8.8 1.2 1.2 2.2.3 2.8Z"/>',
  ticket:
    '<path d="M4 7.6a1.8 1.8 0 0 1 1.8-1.8h12.4A1.8 1.8 0 0 1 20 7.6v2.2a2.2 2.2 0 0 0 0 4.4v2.2a1.8 1.8 0 0 1-1.8 1.8H5.8A1.8 1.8 0 0 1 4 16.4v-2.2a2.2 2.2 0 0 0 0-4.4V7.6Z"/><path d="M14.4 6v12" stroke-dasharray="1.6 2.2"/>',
  calendar: '<rect x="4" y="5.4" width="16" height="14.6" rx="2.4"/><path d="M4 10h16M8.4 3.6v3.4M15.6 3.6v3.4"/>',
  calendarOff:
    '<path d="M6.4 5.4H17.6a2.4 2.4 0 0 1 2.4 2.4v9.8M18.6 19.6a2.4 2.4 0 0 1-1 .4H6.4A2.4 2.4 0 0 1 4 17.6V7.8c0-.4.1-.8.3-1.1"/><path d="M8.4 3.6v1.8M15.6 3.6v3.4M4 10h6M14 10h6"/><path d="m4 4 16 16"/>',
  pin: '<path d="M12 20.4s6.2-5.6 6.2-10.4a6.2 6.2 0 0 0-12.4 0c0 4.8 6.2 10.4 6.2 10.4Z"/><circle cx="12" cy="10" r="2.2"/>',
  share:
    '<path d="M12 3.8v11M8 7.6l4-3.8 4 3.8"/><path d="M8.4 10.6H7.2a2 2 0 0 0-2 2v5.6a2 2 0 0 0 2 2h9.6a2 2 0 0 0 2-2v-5.6a2 2 0 0 0-2-2h-1.2"/>',
  copy: '<rect x="8.4" y="8.4" width="11.2" height="11.2" rx="2.2"/><path d="M15.6 8.4V6.2a1.8 1.8 0 0 0-1.8-1.8H6.2a1.8 1.8 0 0 0-1.8 1.8v7.6a1.8 1.8 0 0 0 1.8 1.8h2.2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  clock: '<circle cx="12" cy="12" r="8.4"/><path d="M12 7.4V12l3 2"/>',
  ban: '<circle cx="12" cy="12" r="8.4"/><path d="m6.1 6.1 11.8 11.8"/>',
  check: '<path d="m5.4 12.6 4.2 4.2 9-9.4"/>',
  flag: '<path d="M5.6 20.6V4.4"/><path d="M5.6 4.8c4.2-2 6.6 2 12.4 0v8.4c-5.8 2-8.2-2-12.4 0"/>',
} as const

const sizes = {
  xs: 'size-(--spacing-md)',
  sm: 'size-(--size-checkbox)',
  md: 'size-(--spacing-lg)',
  lg: 'size-(--spacing-xl)',
  xl: 'size-(--spacing-xxl)',
} as const
</script>

<template>
  <svg
    :class="sizes[props.size]"
    class="shrink-0"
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
