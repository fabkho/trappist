<script setup lang="ts">
// A section's label (design language B), as today's SectionLabel (caption semibold, inkMuted,
// sentence case) with its count or a link at the end, and the room above that opens a section.
defineProps<{ count?: number | string | null; tight?: boolean }>()
</script>

<template>
  <div class="b-label" :class="{ 'b-label--tight': tight }">
    <p class="b-label__text"><slot /></p>
    <slot name="end">
      <span v-if="count != null" class="b-label__count">{{ count }}</span>
    </slot>
  </div>
</template>

<style scoped>
.b-label {
  display: flex;
  align-items: baseline;
  gap: var(--spacing-sm);
  margin: var(--spacing-lg) 0 var(--spacing-rule);
}
.b-label--tight {
  margin-top: 0;
}
.b-label__text {
  flex: 1;
  min-width: 0;
  margin: 0;
  font-size: var(--text-caption);
  line-height: var(--text-caption--line-height);
  font-weight: 600;
  color: var(--color-ink-muted);
}
.b-label__count {
  font-size: var(--text-caption);
  color: var(--color-ink-faint);
  font-variant-numeric: tabular-nums;
}
</style>
