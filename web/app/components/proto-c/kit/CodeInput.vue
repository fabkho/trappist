<script setup lang="ts">
import { computed } from 'vue'
import { useMotifs } from '../variants'

/**
 * Six cells, one field: the real screen (`app/pages/verify.vue`) keeps a single
 * transparent input with `autocomplete="one-time-code"` behind this drawing, so
 * iOS autofill and paste keep working. Here the digits are a prop.
 */
const props = withDefaults(
  defineProps<{
    /** The digits entered so far, e.g. "408". */
    value?: string
    /** `focus` marks the next empty cell with the accent and a caret. */
    state?: 'rest' | 'focus' | 'error'
  }>(),
  { value: '', state: 'focus' },
)

const motifs = useMotifs()
const digits = computed(() => props.value.replace(/\D/g, '').slice(0, 6))

const cell = (index: number) => [
  'flex h-(--size-button) flex-1 items-center justify-center rounded-md bg-surface-lowest text-heading tabular-nums text-ink',
  props.state === 'error'
    ? 'border-[1.5px] border-error'
    : props.state === 'focus' && index === digits.value.length
      ? 'border-[1.5px] border-accent'
      : motifs.value.dashed
        ? 'border border-dashed border-outline'
        : 'border-[0.5px] border-outline',
]
</script>

<template>
  <div class="flex gap-sm">
    <span v-for="index in 6" :key="index" :class="cell(index - 1)">
      <template v-if="digits[index - 1]">{{ digits[index - 1] }}</template>
      <!-- After a wrong code the field is cleared and keeps the focus, so the
           caret stands in the first cell again (app/pages/verify.vue). -->
      <span
        v-else-if="index - 1 === digits.length && (state === 'focus' || state === 'error')"
        class="h-[24px] w-[2px]"
        :class="state === 'error' ? 'bg-error' : 'bg-accent'"
      />
    </span>
  </div>
</template>
