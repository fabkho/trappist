<script setup lang="ts">
import { shake, type WeiterProps } from '../-proto'

// 6 · Rollen. The label is a little drum: it rolls up from "Weiter" to
// "Speichert …" to "✓ Gespeichert", and with the new step on to that step's
// "Weiter". The button says in words what is happening, no icon to decode.
// A refused save rolls back down to "Nicht gespeichert", then to "Weiter".
const props = defineProps<WeiterProps>()
const root = useTemplateRef<HTMLElement>('root')

const word = computed(() => {
  switch (props.phase) {
    case 'saving':
      return 'Speichert …'
    case 'success':
    case 'advancing':
      return 'Gespeichert'
    case 'error':
      return 'Nicht gespeichert'
    default:
      return props.label
  }
})
// The drum turns up while going on, down when it has to go back.
const way = ref<'up' | 'down'>('up')
watch(
  () => props.phase,
  (phase, before) => {
    way.value = phase === 'error' || (phase === 'idle' && before === 'error') ? 'down' : 'up'
    if (phase === 'error') shake(root.value, props.k, props.calm)
  },
  { flush: 'pre' },
)
const name = computed(() => (props.calm ? 'pw-x' : `pw-v6-${way.value}`))
</script>

<template>
  <button
    ref="root"
    type="button"
    class="pw-btn"
    :aria-busy="phase === 'saving'"
    data-testid="protoWeiter.next"
  >
    <span class="pw-press" :data-on="pressed" />
    <Transition :name="name" :mode="calm ? 'out-in' : undefined">
      <span :key="word" class="pw-layer gap-sm">
        <svg
          v-if="word === 'Gespeichert'"
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="m5.2 12.6 4.6 4.6L18.8 7"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
        {{ word }}
      </span>
    </Transition>
  </button>
</template>

<style scoped>
.pw-v6-up-enter-active,
.pw-v6-down-enter-active {
  transition:
    transform calc(var(--duration-standard) * var(--k)) cubic-bezier(0.22, 1, 0.36, 1),
    opacity calc(var(--duration-standard) * var(--k)) ease-out;
}
.pw-v6-up-leave-active,
.pw-v6-down-leave-active {
  transition:
    transform calc(var(--duration-exit) * var(--k)) cubic-bezier(0.32, 0, 0.67, 0),
    opacity calc(var(--duration-exit) * var(--k)) ease-in;
}
.pw-v6-up-enter-from,
.pw-v6-down-leave-to {
  transform: translateY(70%);
  opacity: 0;
}
.pw-v6-up-leave-to,
.pw-v6-down-enter-from {
  transform: translateY(-70%);
  opacity: 0;
}
</style>
