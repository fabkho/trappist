<script setup lang="ts">
// The settings rows' icons the shell's set does not have, in its style
// (docs/DESIGN.md §5: one monochrome rounded-line set, 24 grid, currentColor).
// Static strings of our own, never member input, hence `v-html`.
const props = withDefaults(defineProps<{ name: keyof typeof shapes; size?: 'sm' | 'md' }>(), { size: 'md' })

const shapes = {
  bell: '<path d="M6.2 16.6v-5.4a5.8 5.8 0 0 1 11.6 0v5.4l1.6 1.8H4.6l1.6-1.8Z"/><path d="M10 20.4a2.2 2.2 0 0 0 4 0"/>',
  close: '<path d="m6.8 6.8 10.4 10.4M17.2 6.8 6.8 17.2"/>',
  heart:
    '<path d="M12 19.6s-7.4-4.3-7.4-9.6a4.2 4.2 0 0 1 7.4-2.7A4.2 4.2 0 0 1 19.4 10c0 5.3-7.4 9.6-7.4 9.6Z"/>',
  check: '<circle cx="12" cy="12" r="8.4"/><path d="m8.4 12.2 2.4 2.4 4.8-5"/>',
  download: '<path d="M12 4.4v10.4M7.8 10.8 12 15l4.2-4.2"/><path d="M4.8 15.6v2.2a1.8 1.8 0 0 0 1.8 1.8h10.8a1.8 1.8 0 0 0 1.8-1.8v-2.2"/>',
  eye: '<path d="M2.8 12s3.4-6.2 9.2-6.2 9.2 6.2 9.2 6.2-3.4 6.2-9.2 6.2S2.8 12 2.8 12Z"/><circle cx="12" cy="12" r="2.8"/>',
  eyeOff:
    '<path d="M9.9 6a9 9 0 0 1 2.1-.2c5.8 0 9.2 6.2 9.2 6.2a15.6 15.6 0 0 1-2.4 3.2M6.6 7.4A15 15 0 0 0 2.8 12s3.4 6.2 9.2 6.2a8.7 8.7 0 0 0 4.6-1.3"/><path d="M10 10a2.8 2.8 0 0 0 4 4M4 4l16 16"/>',
  doc: '<path d="M6.6 3.6h7.6l3.8 3.8v11.2a1.8 1.8 0 0 1-1.8 1.8H6.6a1.8 1.8 0 0 1-1.8-1.8V5.4a1.8 1.8 0 0 1 1.8-1.8Z"/><path d="M13.8 3.8v3.8h3.8M8.4 12.4h7.2M8.4 15.8h5"/>',
} as const

const sizes = { sm: 'size-(--size-checkbox)', md: 'size-(--spacing-lg)' } as const
</script>

<template>
  <svg
    :class="sizes[props.size]"
    class="shrink-0"
    viewBox="0 0 24 24"
    fill="none"
    stroke-width="1.6"
    stroke="currentColor"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    v-html="shapes[props.name]"
  />
</template>
