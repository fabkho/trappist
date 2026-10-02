<script setup lang="ts">
import { DURATION, EASE, play, settle, shake, type WeiterProps } from '../-proto'
import ProtoSpinner from '../ProtoSpinner.vue'

// 10 · Umblättern. The book idea: the step is a page. Saving is the spinner;
// when it lands the button leads the turn, the spinner sweeps off to the left
// first, and the page lifts off its left edge and turns over, the next step
// already lying underneath in the page's shadow. Back turns the page back.
const props = defineProps<WeiterProps>()
const root = useTemplateRef<HTMLElement>('root')
const text = useTemplateRef<HTMLElement>('text')
const spinner = useTemplateRef<HTMLElement>('spinner')

watch(
  () => props.phase,
  (phase) => {
    const k = props.k
    if (phase === 'idle') settle(root.value)
    if (phase === 'saving') {
      play(text.value, [{ opacity: 1 }, { opacity: 0 }], DURATION.quick, k)
      play(spinner.value, [{ opacity: 0 }, { opacity: 1 }], DURATION.standard, k, { delay: 60 })
    }
    if (phase === 'success') {
      // The button starts the turn: what it shows is swept off to the left,
      // the way the page is about to go.
      play(
        spinner.value,
        props.calm
          ? [{ opacity: 1 }, { opacity: 0 }]
          : [
              { opacity: 1, transform: 'translateX(0)' },
              { opacity: 0, transform: 'translateX(-56px)' },
            ],
        DURATION.standard,
        k,
        { easing: EASE.in },
      )
    }
    if (phase === 'advancing') {
      // The new label comes in with the turn: from the right, as the next
      // page's word would.
      play(
        text.value,
        props.calm
          ? [{ opacity: 0 }, { opacity: 1 }]
          : [
              { opacity: 0, transform: 'translateX(40px)' },
              { opacity: 1, transform: 'translateX(0)' },
            ],
        props.calm ? DURATION.standard : 560,
        k,
        { easing: 'cubic-bezier(0.45, 0.05, 0.3, 1)', delay: props.calm ? 0 : 120 },
      )
    }
    if (phase === 'error') {
      play(spinner.value, [{ opacity: 1 }, { opacity: 0 }], DURATION.quick, k)
      play(text.value, [{ opacity: 0 }, { opacity: 1 }], DURATION.standard, k)
      shake(root.value, k, props.calm)
    }
  },
)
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
    <span ref="text">{{ label }}</span>
    <span ref="spinner" class="pw-layer opacity-0"><ProtoSpinner /></span>
  </button>
</template>
