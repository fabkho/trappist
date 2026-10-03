<script setup lang="ts" generic="K extends string">
// A segmented choice (Mitglieder's filters, Meldungen's Offen / Erledigt): one
// `surfaceContainer` pill, the chosen segment white with the card shadow. A
// radio group to a screen reader; each segment is a 44 high target. The arrow
// keys move between segments like any radio group.
const props = defineProps<{ options: ReadonlyArray<{ key: K; label: string; count?: number }>; label: string; testid: string }>()
const model = defineModel<K>({ required: true })

const group = ref<HTMLElement>()

function move(step: number) {
  const index = props.options.findIndex((o) => o.key === model.value)
  const next = props.options[(index + step + props.options.length) % props.options.length]
  if (!next) return
  model.value = next.key
  nextTick(() => group.value?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus())
}
</script>

<template>
  <div
    ref="group"
    role="radiogroup"
    :aria-label="label"
    class="grid gap-xs rounded-md bg-surface-container p-xs"
    :style="{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }"
    :data-testid="testid"
    @keydown.right.prevent="move(1)"
    @keydown.down.prevent="move(1)"
    @keydown.left.prevent="move(-1)"
    @keydown.up.prevent="move(-1)"
  >
    <button
      v-for="option in options"
      :key="option.key"
      type="button"
      role="radio"
      :aria-checked="option.key === model"
      :tabindex="option.key === model ? 0 : -1"
      class="segment flex h-(--size-touch) min-w-0 items-center justify-center gap-xs rounded-sm px-xs text-caption font-medium focus-visible:outline-2 focus-visible:outline-accent"
      :class="option.key === model ? 'bg-surface-lowest text-ink shadow-card' : 'text-ink-muted'"
      :data-testid="`${testid}.${option.key}`"
      @click="model = option.key"
    >
      <span class="truncate">{{ option.label }}</span>
      <span v-if="option.count" class="tabular-nums text-ink-faint">{{ option.count }}</span>
    </button>
  </div>
</template>

<style scoped>
/* docs/MOTION.md: the chosen segment settles over `quick`; Reduce Motion, at once. */
.segment {
  transition:
    background-color var(--duration-quick) ease-out,
    color var(--duration-quick) ease-out;
}
@media (prefers-reduced-motion: reduce) {
  .segment {
    transition: none;
  }
}
</style>
