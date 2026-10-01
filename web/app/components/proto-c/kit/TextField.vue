<script setup lang="ts">
import { computed } from 'vue'
import { useMotifs } from '../variants'
import Overline from './Overline.vue'

/**
 * A static drawing of the real input (docs/DESIGN.md §6): nothing is typed in a
 * prototype, so the state is a prop. `focus` draws the caret, `error` puts the
 * sentence below the field.
 */
const props = withDefaults(
  defineProps<{
    label?: string
    /** What stands in the field. Empty falls back to the placeholder. */
    value?: string
    placeholder?: string
    state?: 'rest' | 'focus' | 'error' | 'disabled'
    /** Helper sentence under the field, inkFaint. */
    hint?: string
    /** Error sentence under the field; implies the error state. */
    error?: string
    /** Taller box for free text. */
    multiline?: boolean
  }>(),
  { state: 'rest', value: '', multiline: false },
)

const motifs = useMotifs()
const state = computed(() => (props.error ? 'error' : props.state))

const box = computed(() => [
  'flex w-full items-center rounded-md px-input-h font-sans text-body',
  props.multiline ? 'min-h-[88px] items-start py-input-v' : 'h-[52px]',
  state.value === 'disabled' ? 'bg-surface-high' : 'bg-surface-lowest',
  state.value === 'focus'
    ? 'border-[1.5px] border-accent'
    : state.value === 'error'
      ? 'border-[1.5px] border-error'
      : motifs.value.dashed
        ? 'border border-dashed border-outline'
        : 'border-[0.5px] border-outline',
])
</script>

<template>
  <div class="flex flex-col gap-[6px]">
    <Overline v-if="label" kind="field">{{ label }}</Overline>

    <div :class="box">
      <span class="truncate" :class="state === 'disabled' ? 'text-ink-faint' : value ? 'text-ink' : 'text-ink-faint'">
        {{ value || placeholder }}
      </span>
      <span v-if="state === 'focus'" class="ml-[1px] h-[22px] w-[2px] bg-accent" />
    </div>

    <p v-if="error" class="text-caption text-error">{{ error }}</p>
    <p v-else-if="hint" class="text-caption text-ink-faint">{{ hint }}</p>
  </div>
</template>
