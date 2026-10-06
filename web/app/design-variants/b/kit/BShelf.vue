<script setup lang="ts">
// A shelf (design language B): a row that scrolls sideways and runs off the screen's right
// edge, so it reads as "there is more". `board` stands the books on a board (the Top 3).
defineProps<{ board?: boolean }>()
</script>

<template>
  <div class="b-shelf" :class="{ 'b-shelf--board': board }">
    <slot />
  </div>
</template>

<style scoped>
.b-shelf {
  display: flex;
  align-items: flex-end;
  gap: var(--spacing-md);
  overflow-x: auto;
  scrollbar-width: none;
  margin-right: calc(-1 * var(--spacing-screen));
  padding: var(--spacing-xs) var(--spacing-screen) var(--spacing-sm) 0;
}
.b-shelf::-webkit-scrollbar {
  display: none;
}
.b-shelf--board {
  margin-right: 0;
  padding: var(--spacing-xs) var(--spacing-xs) var(--spacing-rule);
  border-bottom: 3px solid var(--color-surface-container);
  box-shadow: 0 6px 8px -6px color-mix(in srgb, var(--color-ink) 25%, transparent);
  overflow: visible;
}
</style>
