<script setup lang="ts">
// A chip in a set (design language B): `soft` for what is hers or picked (genres, weekends),
// `plain` for the rest of what she likes, `line` for things from outside (a drink, a series).
withDefaults(defineProps<{ tone?: 'soft' | 'plain' | 'line' }>(), { tone: 'plain' })
</script>

<template>
  <span class="b-chip" :class="`b-chip--${tone}`"><slot /></span>
</template>

<style scoped>
.b-chip {
  display: inline-flex;
  align-items: center;
  gap: var(--spacing-xs);
  height: 36px;
  padding: 0 var(--spacing-md);
  border-radius: var(--radius-pill);
  font-size: var(--text-label);
  font-weight: 500;
  white-space: nowrap;
}
.b-chip--soft {
  background: var(--color-accent-soft);
  color: var(--color-on-accent-soft);
}
.b-chip--plain {
  background: var(--color-surface-low);
  color: var(--color-ink-muted);
}
.b-chip--line {
  color: var(--color-ink-muted);
  box-shadow: inset 0 0 0 0.75px var(--color-outline);
}
</style>
