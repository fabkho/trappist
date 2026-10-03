<script setup lang="ts">
// The prototype's icons: the shell's set (`ShellIcon`, `SettingsIcon`) plus what
// the Orga area needs, drawn in the same style (docs/DESIGN.md §5: one monochrome
// rounded-line set, 24 grid, currentColor). Static strings, never member input.
const props = withDefaults(
  defineProps<{ name: keyof typeof shapes; size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'; stroke?: number }>(),
  { size: 'md', stroke: 1.6 },
)

const shapes = {
  map: '<path d="M9 4 3.5 6.2v13.3L9 17.3l6 2.5 5.5-2.3V4.2L15 6.5 9 4Z"/><path d="M9 4v13.3M15 6.5v13.3"/>',
  inbox:
    '<path d="M3.5 13.5h4l1.4 2.6h6.2l1.4-2.6h4"/><path d="M6.2 5.5h11.6l2.7 8v3.6a2 2 0 0 1-2 2H5.5a2 2 0 0 1-2-2v-3.6l2.7-8Z"/>',
  person:
    '<circle cx="12" cy="8.2" r="3.7"/><path d="M4.8 20c1.3-3.6 3.9-5.4 7.2-5.4s5.9 1.8 7.2 5.4"/>',
  people:
    '<circle cx="9.2" cy="8.6" r="3.3"/><path d="M3.4 19.4c1-3.1 3.2-4.7 5.8-4.7s4.8 1.6 5.8 4.7"/><path d="M15.2 5.6a3.2 3.2 0 0 1 0 6.1M17.2 14.9c1.6.6 2.7 2 3.4 4.3"/>',
  orga:
    '<path d="M8.6 4.4H7a2 2 0 0 0-2 2v12.2a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V6.4a2 2 0 0 0-2-2h-1.6"/><rect x="8.6" y="3" width="6.8" height="3.2" rx="1.2"/><path d="m9 13.4 2.1 2.1 4-4.2"/>',
  chevronLeft: '<path d="m14.5 5-7 7 7 7"/>',
  chevronRight: '<path d="m9.5 5 7 7-7 7"/>',
  chevronDown: '<path d="m5.5 9.5 6.5 6.5 6.5-6.5"/>',
  gear:
    '<circle cx="12" cy="12" r="3.2"/><path d="M19.4 12c0-.5 0-.9-.1-1.3l1.9-1.4-1.9-3.3-2.2 1a7.5 7.5 0 0 0-2.3-1.3L14.4 3.4H9.6l-.4 2.3a7.5 7.5 0 0 0-2.3 1.3l-2.2-1-1.9 3.3 1.9 1.4a7.7 7.7 0 0 0 0 2.6l-1.9 1.4 1.9 3.3 2.2-1c.7.6 1.4 1 2.3 1.3l.4 2.3h4.8l.4-2.3c.9-.3 1.6-.7 2.3-1.3l2.2 1 1.9-3.3-1.9-1.4c.1-.4.1-.8.1-1.3Z"/>',
  pencil: '<path d="M4.4 19.6h3.1L19.2 7.9a2.2 2.2 0 0 0-3.1-3.1L4.4 16.5v3.1Z"/>',
  book: '<path d="M4.6 5.6a2.1 2.1 0 0 1 2.1-2.1h12.7v15H6.7a2.1 2.1 0 0 0-2.1 2.1V5.6Z"/><path d="M4.6 18.4h14.8"/>',
  lock: '<rect x="4.6" y="10.4" width="14.8" height="9.8" rx="2.6"/><path d="M8.2 10.4V7.8a3.8 3.8 0 0 1 7.6 0v2.6"/>',
  unlock: '<rect x="4.6" y="10.4" width="14.8" height="9.8" rx="2.6"/><path d="M8.2 10.4V7.8a3.8 3.8 0 0 1 7.3-1.5"/>',
  shield: '<path d="M12 3.4 5.2 6v5.4c0 4.2 2.8 7.5 6.8 8.9 4-1.4 6.8-4.7 6.8-8.9V6L12 3.4Z"/>',
  cake:
    '<path d="M4.4 20.2h15.2M5.4 20.2v-6.6a2 2 0 0 1 2-2h9.2a2 2 0 0 1 2 2v6.6"/><path d="M5.4 15.6c1.3 1 2.5 1 3.8 0s2.5-1 3.8 0 2.5 1 3.8 0 1.5-.6 1.8-.4"/><path d="M12 11.6V8.4"/><path d="M12 6.2c-.9-.6-1.1-1.6-.3-2.8.8 1.2 1.2 2.2.3 2.8Z"/>',
  ticket:
    '<path d="M4 7.6a1.8 1.8 0 0 1 1.8-1.8h12.4A1.8 1.8 0 0 1 20 7.6v2.2a2.2 2.2 0 0 0 0 4.4v2.2a1.8 1.8 0 0 1-1.8 1.8H5.8A1.8 1.8 0 0 1 4 16.4v-2.2a2.2 2.2 0 0 0 0-4.4V7.6Z"/><path d="M14.4 6v12" stroke-dasharray="1.6 2.2"/>',
  calendar:
    '<rect x="4" y="5.4" width="16" height="14.6" rx="2.4"/><path d="M4 10h16M8.4 3.6v3.4M15.6 3.6v3.4"/>',
  flag: '<path d="M5.6 20.6V4.4"/><path d="M5.6 4.8c4.2-2 6.6 2 12.4 0v8.4c-5.8 2-8.2-2-12.4 0"/>',
  search: '<circle cx="10.8" cy="10.8" r="6.2"/><path d="m15.4 15.4 4.4 4.4"/>',
  qr: '<rect x="4" y="4" width="6.4" height="6.4" rx="1.2"/><rect x="13.6" y="4" width="6.4" height="6.4" rx="1.2"/><rect x="4" y="13.6" width="6.4" height="6.4" rx="1.2"/><path d="M13.6 13.6h2.6v2.6M20 13.6v.1M13.6 20h.1M17 20h3v-3"/>',
  share: '<path d="M12 3.8v11M8 7.6l4-3.8 4 3.8"/><path d="M8.4 10.6H7.2a2 2 0 0 0-2 2v5.6a2 2 0 0 0 2 2h9.6a2 2 0 0 0 2-2v-5.6a2 2 0 0 0-2-2h-1.2"/>',
  copy: '<rect x="8.4" y="8.4" width="11.2" height="11.2" rx="2.2"/><path d="M15.6 8.4V6.2a1.8 1.8 0 0 0-1.8-1.8H6.2a1.8 1.8 0 0 0-1.8 1.8v7.6a1.8 1.8 0 0 0 1.8 1.8h2.2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m5.4 12.6 4.2 4.2 9-9.4"/>',
  checkCircle: '<circle cx="12" cy="12" r="8.4"/><path d="m8.4 12.2 2.4 2.4 4.8-5"/>',
  clock: '<circle cx="12" cy="12" r="8.4"/><path d="M12 7.4V12l3 2"/>',
  ban: '<circle cx="12" cy="12" r="8.4"/><path d="m6.1 6.1 11.8 11.8"/>',
  star: '<path d="m12 4 2.4 4.9 5.4.8-3.9 3.8.9 5.4-4.8-2.6-4.8 2.6.9-5.4-3.9-3.8 5.4-.8L12 4Z"/>',
  chat: '<path d="M5 6.6a2.2 2.2 0 0 1 2.2-2.2h9.6A2.2 2.2 0 0 1 19 6.6v7.2a2.2 2.2 0 0 1-2.2 2.2h-5.6L7 19.6V16H7.2A2.2 2.2 0 0 1 5 13.8V6.6Z"/>',
  more: '<circle cx="6" cy="12" r="1.1" fill="currentColor"/><circle cx="12" cy="12" r="1.1" fill="currentColor"/><circle cx="18" cy="12" r="1.1" fill="currentColor"/>',
  pin: '<path d="M12 20.4s6.2-5.6 6.2-10.4a6.2 6.2 0 0 0-12.4 0c0 4.8 6.2 10.4 6.2 10.4Z"/><circle cx="12" cy="10" r="2.2"/>',
  mail: '<rect x="3.8" y="5.6" width="16.4" height="12.8" rx="2.2"/><path d="m4.4 7 7.6 5.6L19.6 7"/>',
  close: '<path d="m6.5 6.5 11 11M17.5 6.5l-11 11"/>',
  history: '<path d="M4.6 12a7.4 7.4 0 1 0 2.2-5.2"/><path d="M4.4 4.6v3.6H8"/><path d="M12 8.2V12l2.6 1.6"/>',
  link: '<path d="M10.2 13.8a3.4 3.4 0 0 0 4.8 0l3-3a3.4 3.4 0 0 0-4.8-4.8l-1 1"/><path d="M13.8 10.2a3.4 3.4 0 0 0-4.8 0l-3 3a3.4 3.4 0 0 0 4.8 4.8l1-1"/>',
  eyeOff: '<path d="M3.6 12s3-5.6 8.4-5.6c1.4 0 2.6.4 3.7.9M20.4 12s-1.1 2.1-3.2 3.7M9.9 17.2c.7.2 1.4.3 2.1.3"/><path d="m4.6 4.6 14.8 14.8"/>',
  heart:
    '<path d="M12 19.6s-7.4-4.3-7.4-9.6a4.2 4.2 0 0 1 7.4-2.7A4.2 4.2 0 0 1 19.4 10c0 5.3-7.4 9.6-7.4 9.6Z"/>',
  send: '<path d="M4.6 11.6 19.4 4.6l-5 15-2.8-6.2-7-1.8Z"/><path d="m11.6 13.4 3.6-3.6"/>',
  userPlus:
    '<circle cx="10" cy="8.2" r="3.6"/><path d="M3.4 19.6c1.1-3.3 3.6-5 6.6-5 1.4 0 2.6.3 3.6 1"/><path d="M18 13v6M15 16h6"/>',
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
