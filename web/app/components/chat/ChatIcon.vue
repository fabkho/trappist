<script setup lang="ts">
// The chat's glyphs in the one rounded-line set (docs/DESIGN.md §5; the same
// 24 grid, stroke and caps as `ShellIcon`), drawn from the prototype's phone,
// copy and send. Static strings of our own, never member input.
const props = withDefaults(defineProps<{ name: keyof typeof shapes; size?: 'xs' | 'sm' | 'md' }>(), {
  size: 'md',
})

const shapes = {
  phone:
    '<path d="M6.6 3.8h2.6l1.5 3.9-1.9 1.2a10.6 10.6 0 0 0 6.3 6.3l1.2-1.9 3.9 1.5v2.6a2 2 0 0 1-2.2 2C10.9 18.9 5.1 13.1 4.6 6a2 2 0 0 1 2-2.2Z"/>',
  copy: '<rect x="8.6" y="8.6" width="11" height="11" rx="2.4"/><path d="M15.4 8.6V6.4a2 2 0 0 0-2-2H6.4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2.2"/>',
  send: '<path d="M20.2 3.8 10.4 13.6"/><path d="m20.2 3.8-6.3 16.4-3.5-6.6-6.6-3.5 16.4-6.3Z"/>',
  check: '<path d="m5 12.5 4.4 4.4L19 7.3"/>',
  photo:
    '<rect x="3.8" y="5" width="16.4" height="14" rx="2.6"/><circle cx="9" cy="10" r="1.6"/><path d="m4.6 17.4 4.6-4.4 3.4 3 2.6-2.4 4.2 4"/>',
  close: '<path d="m6.5 6.5 11 11M17.5 6.5l-11 11"/>',
} as const

const sizes = {
  xs: 'size-(--spacing-md)',
  sm: 'size-(--size-checkbox)',
  md: 'size-(--spacing-lg)',
} as const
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
