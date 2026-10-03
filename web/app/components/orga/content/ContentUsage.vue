<script setup lang="ts">
// How much of a code is used: a thin bar on `surfaceHigh`, the used part in
// `accent` while the code lives, in `inkFaint` once it is spent or ended
// (Orga prototype, `OUsage`). The number next to it says it; the bar only shows it.
const props = withDefaults(defineProps<{ uses: number; max: number; done?: boolean }>(), { done: false })
const pct = computed(() => (props.max > 0 ? Math.min(100, Math.round((props.uses / props.max) * 100)) : 0))
</script>

<template>
  <span class="block h-xs w-full overflow-hidden rounded-pill bg-surface-high" aria-hidden="true">
    <span class="block h-full rounded-pill" :class="done ? 'bg-ink-faint' : 'bg-accent'" :style="{ width: `${pct}%` }" />
  </span>
</template>
