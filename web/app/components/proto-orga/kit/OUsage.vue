<script setup lang="ts">
/**
 * How much of a code is used: a thin bar on `surfaceHigh`, the used part in
 * `accent` while the code lives, in `inkFaint` once it is spent or ended.
 */
const props = withDefaults(defineProps<{ uses: number; max: number; done?: boolean; thick?: boolean }>(), {
  done: false,
  thick: false,
})
const pct = computed(() => Math.min(100, Math.round((props.uses / props.max) * 100)))
</script>

<template>
  <span class="block w-full overflow-hidden rounded-pill bg-surface-high" :class="thick ? 'h-sm' : 'h-xs'">
    <span class="block h-full rounded-pill" :class="done ? 'bg-ink-faint' : 'bg-accent'" :style="{ width: `${pct}%` }" />
  </span>
</template>
