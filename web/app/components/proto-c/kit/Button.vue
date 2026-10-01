<script setup lang="ts">
import { computed } from 'vue'
import { useMotifs } from '../variants'

/**
 * docs/DESIGN.md §6. Four tones, no colored secondary, no borders on buttons.
 * `busy` replaces the label with a spinner without changing the width;
 * `disabled` fills surfaceHigh with an inkFaint label.
 */
const props = withDefaults(
  defineProps<{
    tone?: 'primary' | 'secondary' | 'tertiary' | 'destructive'
    busy?: boolean
    disabled?: boolean
    /** Full width — the default in forms. */
    block?: boolean
  }>(),
  { tone: 'primary', busy: false, disabled: false, block: true },
)

const motifs = useMotifs()

const filled = computed(() => props.tone === 'primary' || props.tone === 'secondary')

const classes = computed(() => [
  'relative inline-flex items-center justify-center rounded-pill font-sans text-label font-medium whitespace-nowrap',
  props.block ? 'w-full' : 'px-lg',
  filled.value ? 'h-(--size-button)' : 'h-(--size-touch)',
  props.disabled && filled.value ? 'bg-surface-high text-ink-faint' : '',
  props.disabled && !filled.value ? 'text-ink-faint' : '',
  !props.disabled && props.tone === 'primary' ? 'bg-accent text-on-accent' : '',
  !props.disabled && props.tone === 'secondary' ? 'bg-surface-low text-ink' : '',
  !props.disabled && props.tone === 'tertiary' ? 'text-accent' : '',
  !props.disabled && props.tone === 'destructive' ? 'text-error' : '',
  // The flyer sets its buttons a shade tighter and in small caps spacing.
  motifs.value.outlinedChips && filled.value ? 'tracking-[0.3px]' : '',
])
</script>

<template>
  <button type="button" :class="classes" :disabled="disabled || busy">
    <span v-if="busy" class="absolute inset-0 flex items-center justify-center">
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true" class="animate-spin">
        <circle cx="10" cy="10" r="8" stroke="currentColor" stroke-opacity="0.3" stroke-width="2" />
        <path d="M18 10a8 8 0 0 0-8-8" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
      </svg>
    </span>
    <span :class="busy ? 'invisible' : ''"><slot /></span>
  </button>
</template>
