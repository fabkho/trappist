<script setup lang="ts">
import { computed } from 'vue'
import { MONTHS, dayOf } from '~/components/orga/content/format'

// A date as a calendar leaf (design language B, b-3-orga): the month as a small overline over
// the day in large light type — the figure of a weekend. `block` is the raised version for a
// hero card (on a tinted panel), the plain one is a row's lead.
const props = defineProps<{ iso: string; block?: boolean }>()

const day = computed(() => dayOf(props.iso))
const month = computed(() => MONTHS[day.value.getUTCMonth()]?.slice(0, 3) ?? '')
</script>

<template>
  <span class="b-leaf" :class="{ 'b-leaf--block': block }" aria-hidden="true">
    <span class="b-leaf__month">{{ month }}</span>
    <span class="b-leaf__day">{{ day.getUTCDate() }}</span>
  </span>
</template>

<style scoped>
.b-leaf {
  display: flex;
  width: 44px;
  flex-shrink: 0;
  flex-direction: column;
  align-items: center;
  gap: 2px;
}
.b-leaf--block {
  width: 56px;
  padding: var(--spacing-sm) 0;
  border-radius: var(--radius-md);
  background: var(--color-surface-low);
}
.b-leaf__month {
  font-size: 10px;
  line-height: 1;
  font-weight: 600;
  letter-spacing: var(--tracking-overline);
  text-transform: uppercase;
  color: var(--color-ink-faint);
}
.b-leaf__day {
  font-weight: 300;
  font-size: 22px;
  line-height: 1;
  font-variant-numeric: tabular-nums;
}
.b-leaf--block .b-leaf__day {
  font-size: 26px;
}
</style>
