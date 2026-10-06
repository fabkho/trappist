<script setup lang="ts">
// A group of rows in one white container, as iOS groups its settings (the owner's wish after
// the first click-through: "a section of settings wrapped inside one white container"). Today's
// card surface: surfaceLowest, hairline, the resting card shadow. The `BRow`s inside get the
// card's inner padding; their hairline runs from the text to the container's edge.
</script>

<template>
  <div class="b-group"><slot /></div>
</template>

<style scoped>
.b-group {
  --b-row-inset: var(--spacing-card);
  overflow: hidden;
  border-radius: var(--radius-lg);
  background: var(--color-surface-lowest);
  border: var(--stroke-hairline) solid color-mix(in oklab, var(--color-outline) 50%, transparent);
  box-shadow: 0 4px 20px color-mix(in srgb, var(--color-ink) 6%, transparent);
}
</style>
