<script setup lang="ts">
import { computed, resolveComponent } from 'vue'

// A row (design language B: "rows, not tiles"): something in front (a face, an icon, a date),
// the text, something at the end; the hairline runs under the text only, never under the face,
// and there is no box around the list. A link with `to`, a button with `button`, else plain.
const props = defineProps<{ to?: string; button?: boolean; last?: boolean; chevron?: boolean }>()
defineEmits<{ click: [event: MouseEvent] }>()

const NuxtLink = resolveComponent('NuxtLink')
const tag = computed(() => (props.to ? NuxtLink : props.button ? 'button' : 'div'))
</script>

<template>
  <component :is="tag" :to="to" :type="button ? 'button' : undefined" class="b-row" @click="$emit('click', $event)">
    <span v-if="$slots.lead" class="b-row__lead"><slot name="lead" /></span>
    <span class="b-row__body" :class="{ 'b-row__body--last': last }">
      <span class="b-row__text"><slot /></span>
      <slot name="end" />
      <svg v-if="chevron" class="b-row__chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="m9.5 5 7 7-7 7" />
      </svg>
    </span>
  </component>
</template>

<style scoped>
.b-row {
  all: unset;
  box-sizing: border-box;
  display: flex;
  width: 100%;
  align-items: center;
  gap: var(--spacing-md);
  padding-left: var(--b-row-inset, 0);
  color: var(--color-ink);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
div.b-row {
  cursor: default;
}
.b-row:focus-visible {
  outline: var(--stroke-focus) solid var(--color-accent);
  outline-offset: 2px;
  border-radius: var(--radius-sm);
}
.b-row__lead {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  min-width: var(--size-avatar-md);
  color: var(--color-ink-muted);
}
.b-row__body {
  display: flex;
  flex: 1;
  min-width: 0;
  min-height: var(--size-row-min);
  align-items: center;
  gap: var(--spacing-rule);
  padding: var(--spacing-rule) var(--b-row-inset, 0) var(--spacing-rule) 0;
  border-bottom: var(--stroke-hairline) solid color-mix(in oklab, var(--color-outline) 55%, transparent);
}
.b-row__body--last {
  border-bottom: 0;
}
.b-row__text {
  display: flex;
  flex: 1;
  min-width: 0;
  flex-direction: column;
  font-size: var(--text-body);
  line-height: var(--text-body--line-height);
}
.b-row__chevron {
  width: 18px;
  height: 18px;
  flex-shrink: 0;
  color: var(--color-ink-faint);
}
</style>
