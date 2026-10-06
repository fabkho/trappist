<script setup lang="ts">
import BRow from './BRow.vue'

// A number as a figure (design language B): the label on the left, a caption under it, the
// number large and light on the right, a chevron when it leads somewhere. Hairlines above the
// first and under each, like Libellus' "Read in 2026 · 3".
defineProps<{ label: string; value: number | string; caption?: string | null; accent?: boolean; to?: string; first?: boolean }>()
</script>

<template>
  <div class="b-figure" :class="{ 'b-figure--first': first }">
    <BRow :to="to" :chevron="!!to" last>
      <span class="b-figure__label">{{ label }}</span>
      <span v-if="caption" class="b-figure__caption">{{ caption }}</span>
      <template #end>
        <span class="b-figure__value" :class="{ 'b-figure__value--accent': accent }">{{ value }}</span>
      </template>
    </BRow>
  </div>
</template>

<style scoped>
.b-figure {
  border-bottom: var(--stroke-hairline) solid color-mix(in oklab, var(--color-outline) 55%, transparent);
}
.b-figure--first {
  border-top: var(--stroke-hairline) solid color-mix(in oklab, var(--color-outline) 55%, transparent);
}
.b-figure__label {
  font-size: var(--text-body);
}
.b-figure__caption {
  font-size: var(--text-caption);
  line-height: var(--text-caption--line-height);
  color: var(--color-ink-faint);
}
.b-figure__value {
  font-weight: 300;
  font-size: 2.125rem;
  line-height: 1;
  letter-spacing: -1.2px;
  font-variant-numeric: tabular-nums;
}
.b-figure__value--accent {
  color: var(--color-accent);
}
</style>
