<script setup lang="ts">
import { DURATION, EASE, play, settle, shake, type WeiterProps } from '../-proto'
import ProtoSpinner from '../ProtoSpinner.vue'

// 5 · Kreis. The pill draws in from both sides to a circle the size of its
// height, with the spinner in it: the button gets out of the way while the app
// works. A check appears in the circle when the save lands, the step slides
// through, and on the new step the circle opens back into the pill.
const props = defineProps<WeiterProps>()
const root = useTemplateRef<HTMLElement>('root')
const text = useTemplateRef<HTMLElement>('text')
const spinner = useTemplateRef<HTMLElement>('spinner')
const check = useTemplateRef<HTMLElement>('check')

// Only the visible shape changes (a clip, no layout): the button keeps its box.
// In px, not calc(): WebKit does not interpolate a calc() inset.
const PILL = 'inset(0px 0px 0px 0px round 25px)'
function circle() {
  const width = props.origin?.width ?? root.value?.offsetWidth ?? 353
  const side = Math.max(0, (width - 50) / 2)
  return `inset(0px ${side}px 0px ${side}px round 25px)`
}

watch(
  () => props.phase,
  (phase) => {
    const k = props.k
    if (phase === 'idle') settle(root.value)
    if (phase === 'saving') {
      play(text.value, [{ opacity: 1 }, { opacity: 0 }], DURATION.quick, k)
      if (!props.calm) {
        play(root.value, [{ clipPath: PILL }, { clipPath: circle() }], DURATION.gentle, k, {
          easing: EASE.outQuint,
        })
      }
      play(spinner.value, [{ opacity: 0 }, { opacity: 1 }], DURATION.standard, k, { delay: 120 })
    }
    if (phase === 'success') {
      play(spinner.value, [{ opacity: 1 }, { opacity: 0 }], DURATION.quick, k)
      play(
        check.value,
        props.calm
          ? [{ opacity: 0 }, { opacity: 1 }]
          : [
              { opacity: 0, transform: 'scale(0.6)' },
              { opacity: 1, transform: 'scale(1)' },
            ],
        DURATION.standard,
        k,
        { easing: EASE.outCubic },
      )
    }
    if (phase === 'arrived' || phase === 'error') {
      if (!props.calm) {
        play(root.value, [{ clipPath: circle() }, { clipPath: PILL }], DURATION.gentle, k, {
          easing: EASE.outQuint,
        })
      }
      play(phase === 'error' ? spinner.value : check.value, [{ opacity: 1 }, { opacity: 0 }], DURATION.quick, k)
      play(text.value, [{ opacity: 0 }, { opacity: 1 }], DURATION.standard, k, { delay: 140 })
      if (phase === 'error') setTimeout(() => shake(root.value, k, props.calm), (DURATION.gentle - 60) * k)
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
    <span ref="check" class="pw-layer opacity-0">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="m5.2 12.6 4.6 4.6L18.8 7"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    </span>
  </button>
</template>
