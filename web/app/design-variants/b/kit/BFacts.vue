<script setup lang="ts">
// Small facts side by side (design language B): up to three little cards, the value over its
// label, e.g. "Deutsch · liest sie", the emojis, "2 · Wochenenden".
defineProps<{ facts: { value: string; label: string }[] }>()
</script>

<template>
  <dl class="b-facts" :style="{ gridTemplateColumns: `repeat(${Math.max(facts.length, 1)}, minmax(0, 1fr))` }">
    <div v-for="fact in facts" :key="fact.label" class="b-fact">
      <dt class="b-fact__label">{{ fact.label }}</dt>
      <dd class="b-fact__value">{{ fact.value }}</dd>
    </div>
  </dl>
</template>

<style scoped>
.b-facts {
  display: grid;
  gap: var(--spacing-sm);
  margin: 0;
}
.b-fact {
  display: flex;
  flex-direction: column-reverse;
  min-width: 0;
  padding: var(--spacing-rule) var(--spacing-rule) var(--spacing-rule) calc(var(--spacing-rule) + 2px);
  border-radius: var(--radius-md);
  background: var(--color-surface-lowest);
  border: var(--stroke-hairline) solid color-mix(in oklab, var(--color-outline) 50%, transparent);
  box-shadow: 0 4px 20px color-mix(in srgb, var(--color-ink) 6%, transparent);
}
.b-fact__value {
  margin: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: var(--text-label);
  line-height: var(--text-label--line-height);
  font-weight: 500;
}
.b-fact__label {
  font-size: var(--text-caption);
  color: var(--color-ink-faint);
}
</style>
