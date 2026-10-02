<script setup lang="ts">
// The one monochrome rounded-line set (docs/DESIGN.md §5), 24 grid, currentColor,
// drawn from the playground's set. The paths are our own static strings, never
// member input, which is why they may be injected as markup.
const props = withDefaults(defineProps<{ name: keyof typeof shapes; size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'; stroke?: number }>(), {
  size: 'md',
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
  gear:
    '<circle cx="12" cy="12" r="3.2"/><path d="M19.4 12c0-.5 0-.9-.1-1.3l1.9-1.4-1.9-3.3-2.2 1a7.5 7.5 0 0 0-2.3-1.3L14.4 3.4H9.6l-.4 2.3a7.5 7.5 0 0 0-2.3 1.3l-2.2-1-1.9 3.3 1.9 1.4a7.7 7.7 0 0 0 0 2.6l-1.9 1.4 1.9 3.3 2.2-1c.7.6 1.4 1 2.3 1.3l.4 2.3h4.8l.4-2.3c.9-.3 1.6-.7 2.3-1.3l2.2 1 1.9-3.3-1.9-1.4c.1-.4.1-.8.1-1.3Z"/>',
  pencil: '<path d="M4.4 19.6h3.1L19.2 7.9a2.2 2.2 0 0 0-3.1-3.1L4.4 16.5v3.1Z"/>',
  book: '<path d="M4.6 5.6a2.1 2.1 0 0 1 2.1-2.1h12.7v15H6.7a2.1 2.1 0 0 0-2.1 2.1V5.6Z"/><path d="M4.6 18.4h14.8"/>',
  lock: '<rect x="4.6" y="10.4" width="14.8" height="9.8" rx="2.6"/><path d="M8.2 10.4V7.8a3.8 3.8 0 0 1 7.6 0v2.6"/>',
  shield: '<path d="M12 3.4 5.2 6v5.4c0 4.2 2.8 7.5 6.8 8.9 4-1.4 6.8-4.7 6.8-8.9V6L12 3.4Z"/>',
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
