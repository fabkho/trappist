<script setup lang="ts">
import { shake, type WeiterProps } from '../-proto'
import ProtoSpinner from '../ProtoSpinner.vue'

// 1 · Andrücken. The baseline, done carefully: the press sinks the button like
// a finger on paper (scale 0.97, 1 px down, the 8 % ink), the release lets it
// settle back over `standard` instead of snapping. Saving is AppButton's
// spinner in a crossfade; the label comes back with the new step.
const props = defineProps<WeiterProps>()
const root = useTemplateRef<HTMLElement>('root')

const working = computed(() => ['saving', 'success', 'advancing'].includes(props.phase))

watch(
  () => props.phase,
  (phase) => {
    if (phase === 'error') shake(root.value, props.k, props.calm)
  },
)
</script>

<template>
  <button
    ref="root"
    type="button"
    class="pw-btn pw-v1"
    :data-pressed="pressed && !calm"
    :aria-busy="working"
    data-testid="protoWeiter.next"
  >
    <span class="pw-press" :data-on="pressed" />
    <Transition name="pw-x">
      <span v-if="working" class="pw-layer"><ProtoSpinner /></span>
    </Transition>
    <span class="pw-v1-label" :class="working ? 'pw-v1-hidden' : ''">{{ label }}</span>
  </button>
</template>

<style scoped>
/* Release: the button settles back over `standard`, easeOutQuint, no overshoot. */
.pw-v1 {
  transition: transform calc(var(--duration-standard) * var(--k)) cubic-bezier(0.22, 1, 0.36, 1);
}
/* Press: `quick`, easeOut. */
.pw-v1[data-pressed='true'] {
  transform: translateY(1px) scale(0.97);
  transition-duration: calc(var(--duration-quick) * var(--k));
  transition-timing-function: cubic-bezier(0, 0, 0.58, 1);
}
.pw-v1-label {
  transition: opacity calc(var(--duration-standard) * var(--k)) ease-out;
}
.pw-v1-hidden {
  opacity: 0;
  transition-duration: calc(var(--duration-quick) * var(--k));
}
</style>
