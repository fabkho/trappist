<script setup lang="ts">
// The Bento unit the Inbox and the profile are laid out in (docs/DESIGN.md §6,
// "Kacheln"): a compact, generously rounded block. `tone="accent"` is the pale
// periwinkle fill the requests tile uses, `quiet` the flat one for a secondary
// pair of tiles.
const props = withDefaults(
  defineProps<{ tone?: 'plain' | 'accent' | 'quiet'; flush?: boolean }>(),
  { tone: 'plain', flush: false },
)

const classes = computed(() => [
  'rounded-xl',
  props.flush ? '' : 'p-card',
  props.tone === 'accent' ? 'bg-accent-soft text-on-accent-soft' : '',
  props.tone === 'quiet' ? 'bg-surface-low text-ink' : '',
  props.tone === 'plain'
    ? 'border-(length:--stroke-hairline) border-outline/50 bg-surface-lowest text-ink shadow-card'
    : '',
])
</script>

<template>
  <div :class="classes">
    <slot />
  </div>
</template>
