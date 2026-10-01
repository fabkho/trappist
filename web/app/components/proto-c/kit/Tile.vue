<script setup lang="ts">
import { computed } from 'vue'
import { useMotifs } from '../variants'

/**
 * The Bento inbox unit (the one screen that keeps prototype B's structure):
 * a compact, generously rounded block. `tone="accent"` is the soft fill the
 * requests tile uses — no clay or sage tints, the Bookretreats palette only.
 */
const props = withDefaults(
  defineProps<{ tone?: 'plain' | 'accent' | 'quiet'; flush?: boolean }>(),
  { tone: 'plain', flush: false },
)

const motifs = useMotifs()

const classes = computed(() => [
  'rounded-xl',
  props.flush ? '' : 'p-card',
  props.tone === 'accent' ? 'bg-accent-soft text-on-accent-soft' : '',
  props.tone === 'quiet' ? 'bg-surface-low text-ink' : '',
  props.tone === 'plain' ? 'bg-surface-lowest text-ink' : '',
  motifs.value.dashed
    ? props.tone === 'accent'
      ? 'border border-dashed border-accent/50'
      : 'border border-dashed border-outline'
    : props.tone === 'plain'
      ? 'border-[0.5px] border-outline/50 shadow-card'
      : '',
])
</script>

<template>
  <div :class="classes">
    <slot />
  </div>
</template>
