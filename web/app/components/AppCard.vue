<script setup lang="ts">
// Resting surface for grouped content (docs/DESIGN.md §4): white, a hairline
// and one soft shadow — the only elevation a card ever gets. `flush` drops the
// inner padding for list rows that bring their own.
withDefaults(defineProps<{ flush?: boolean }>(), { flush: false })
</script>

<template>
  <div
    class="rounded-lg border-(length:--stroke-hairline) border-outline/50 bg-surface-lowest shadow-card"
    :class="flush ? '' : 'p-card'"
  >
    <slot />
  </div>
</template>
