<script setup lang="ts">
// How much of a code is used: UiProgress' line (layout C) — a hairline-strong
// rule, the used part in `accent` while the code lives, in `inkFaint` once it
// is spent or ended. The number next to it says it; the bar only shows it.
const props = withDefaults(defineProps<{ uses: number; max: number; done?: boolean }>(), { done: false })
const pct = computed(() => (props.max > 0 ? Math.min(100, Math.round((props.uses / props.max) * 100)) : 0))
</script>

<template>
  <span class="block h-(--stroke-focus) w-full overflow-hidden rounded-pill bg-hairline-strong" aria-hidden="true">
    <span class="block h-full rounded-pill" :class="done ? 'bg-ink-faint' : 'bg-accent'" :style="{ width: `${pct}%` }" />
  </span>
</template>
