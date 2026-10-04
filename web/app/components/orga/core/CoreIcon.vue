<script setup lang="ts">
// The Orga screens' icons, drawn in the shell's set (docs/DESIGN.md §5: one
// monochrome rounded-line set, 24 grid, currentColor), from the Orga prototype
// (`proto-orga/kit/OIcon.vue`). Static strings, never member input, which is
// why they may be injected as markup.
const props = withDefaults(
  defineProps<{ name: keyof typeof shapes; size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'; stroke?: number }>(),
  { size: 'md', stroke: 1.6 },
)

const shapes = {
  orga: '<path d="M8.6 4.4H7a2 2 0 0 0-2 2v12.2a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V6.4a2 2 0 0 0-2-2h-1.6"/><rect x="8.6" y="3" width="6.8" height="3.2" rx="1.2"/><path d="m9 13.4 2.1 2.1 4-4.2"/>',
  people:
    '<circle cx="9.2" cy="8.6" r="3.3"/><path d="M3.4 19.4c1-3.1 3.2-4.7 5.8-4.7s4.8 1.6 5.8 4.7"/><path d="M15.2 5.6a3.2 3.2 0 0 1 0 6.1M17.2 14.9c1.6.6 2.7 2 3.4 4.3"/>',
  person: '<circle cx="12" cy="8.2" r="3.7"/><path d="M4.8 20c1.3-3.6 3.9-5.4 7.2-5.4s5.9 1.8 7.2 5.4"/>',
  userPlus:
    '<circle cx="10" cy="8.2" r="3.6"/><path d="M3.4 19.6c1.1-3.3 3.6-5 6.6-5 1.4 0 2.6.3 3.6 1"/><path d="M18 13v6M15 16h6"/>',
  pencil: '<path d="M4.4 19.6h3.1L19.2 7.9a2.2 2.2 0 0 0-3.1-3.1L4.4 16.5v3.1Z"/>',
  book: '<path d="M4.6 5.6a2.1 2.1 0 0 1 2.1-2.1h12.7v15H6.7a2.1 2.1 0 0 0-2.1 2.1V5.6Z"/><path d="M4.6 18.4h14.8"/>',
  lock: '<rect x="4.6" y="10.4" width="14.8" height="9.8" rx="2.6"/><path d="M8.2 10.4V7.8a3.8 3.8 0 0 1 7.6 0v2.6"/>',
  unlock: '<rect x="4.6" y="10.4" width="14.8" height="9.8" rx="2.6"/><path d="M8.2 10.4V7.8a3.8 3.8 0 0 1 7.3-1.5"/>',
  cake: '<path d="M4.4 20.2h15.2M5.4 20.2v-6.6a2 2 0 0 1 2-2h9.2a2 2 0 0 1 2 2v6.6"/><path d="M5.4 15.6c1.3 1 2.5 1 3.8 0s2.5-1 3.8 0 2.5 1 3.8 0 1.5-.6 1.8-.4"/><path d="M12 11.6V8.4"/><path d="M12 6.2c-.9-.6-1.1-1.6-.3-2.8.8 1.2 1.2 2.2.3 2.8Z"/>',
  ticket:
    '<path d="M4 7.6a1.8 1.8 0 0 1 1.8-1.8h12.4A1.8 1.8 0 0 1 20 7.6v2.2a2.2 2.2 0 0 0 0 4.4v2.2a1.8 1.8 0 0 1-1.8 1.8H5.8A1.8 1.8 0 0 1 4 16.4v-2.2a2.2 2.2 0 0 0 0-4.4V7.6Z"/><path d="M14.4 6v12"/>',
  calendar: '<rect x="4" y="5.4" width="16" height="14.6" rx="2.4"/><path d="M4 10h16M8.4 3.6v3.4M15.6 3.6v3.4"/>',
  flag: '<path d="M5.6 20.6V4.4"/><path d="M5.6 4.8c4.2-2 6.6 2 12.4 0v8.4c-5.8 2-8.2-2-12.4 0"/>',
  search: '<circle cx="10.8" cy="10.8" r="6.2"/><path d="m15.4 15.4 4.4 4.4"/>',
  checkCircle: '<circle cx="12" cy="12" r="8.4"/><path d="m8.4 12.2 2.4 2.4 4.8-5"/>',
  ban: '<circle cx="12" cy="12" r="8.4"/><path d="m6.1 6.1 11.8 11.8"/>',
  star: '<path d="m12 4 2.4 4.9 5.4.8-3.9 3.8.9 5.4-4.8-2.6-4.8 2.6.9-5.4-3.9-3.8 5.4-.8L12 4Z"/>',
  chat: '<path d="M5 6.6a2.2 2.2 0 0 1 2.2-2.2h9.6A2.2 2.2 0 0 1 19 6.6v7.2a2.2 2.2 0 0 1-2.2 2.2h-5.6L7 19.6V16H7.2A2.2 2.2 0 0 1 5 13.8V6.6Z"/>',
  mail: '<rect x="3.8" y="5.6" width="16.4" height="12.8" rx="2.2"/><path d="m4.4 7 7.6 5.6L19.6 7"/>',
  history: '<path d="M4.6 12a7.4 7.4 0 1 0 2.2-5.2"/><path d="M4.4 4.6v3.6H8"/><path d="M12 8.2V12l2.6 1.6"/>',
  eyeOff:
    '<path d="M9.9 6a9 9 0 0 1 2.1-.2c5.8 0 9.2 6.2 9.2 6.2a15.6 15.6 0 0 1-2.4 3.2M6.6 7.4A15 15 0 0 0 2.8 12s3.4 6.2 9.2 6.2a8.7 8.7 0 0 0 4.6-1.3"/><path d="M10 10a2.8 2.8 0 0 0 4 4M4 4l16 16"/>',
  eye: '<path d="M2.8 12s3.4-6.2 9.2-6.2 9.2 6.2 9.2 6.2-3.4 6.2-9.2 6.2S2.8 12 2.8 12Z"/><circle cx="12" cy="12" r="2.8"/>',
  close: '<path d="m6.5 6.5 11 11M17.5 6.5l-11 11"/>',
} as const

// Tokens, not pixels: the avatar sizes are the closest scale there is.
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
