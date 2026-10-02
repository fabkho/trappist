<script setup lang="ts">
import { DURATION, EASE, play, settle, shake, type WeiterProps } from '../-proto'

// 3 · Pfeil. An arrow after the label says where "Weiter" goes. The press draws
// it back like a bowstring; while saving it leans forward in a slow pulse;
// when the save lands it is let go, leaves the button to the right, and the
// step follows it with a longer slide ("pull"). A fresh arrow settles in from
// the left on the new step.
const props = defineProps<WeiterProps>()
const root = useTemplateRef<HTMLElement>('root')
const arrow = useTemplateRef<HTMLElement>('arrow')
const text = useTemplateRef<HTMLElement>('text')

let lean: Animation | undefined

watch(
  () => props.phase,
  (phase) => {
    const k = props.k
    lean?.cancel()
    if (phase === 'idle') settle(root.value)
    if (phase === 'saving') {
      if (props.calm) {
        play(arrow.value, [{ opacity: 1 }, { opacity: 0.4 }], DURATION.standard, k)
      } else {
        // From the drawn-back press into a slow lean forward and back.
        play(arrow.value, [{ transform: 'translateX(-3px)' }, { transform: 'translateX(0)' }], DURATION.quick, k, {
          easing: EASE.out,
        })
        lean = arrow.value?.animate(
          [
            { transform: 'translateX(0)' },
            { transform: 'translateX(4px)', offset: 0.45 },
            { transform: 'translateX(0)' },
          ],
          { duration: 900 * k, delay: DURATION.quick * k, iterations: Infinity, easing: 'ease-in-out' },
        )
      }
    }
    if (phase === 'success') {
      if (props.calm) {
        play(arrow.value, [{ opacity: 0.4 }, { opacity: 0 }], DURATION.quick, k)
        return
      }
      // Let go: it accelerates away (a dismissal, so ease-in) and the label
      // gives way a little behind it.
      play(
        arrow.value,
        [
          { transform: 'translateX(0)', opacity: 1 },
          { transform: 'translateX(10px)', opacity: 1, offset: 0.35 },
          { transform: 'translateX(150px)', opacity: 0 },
        ],
        DURATION.standard + 60,
        k,
        { easing: EASE.in },
      )
      play(text.value, [{ transform: 'translateX(0)' }, { transform: 'translateX(6px)' }], DURATION.standard, k, {
        easing: EASE.outCubic,
      })
    }
    if (phase === 'arrived') {
      play(
        text.value,
        props.calm ? [{ opacity: 1 }, { opacity: 1 }] : [{ transform: 'translateX(6px)' }, { transform: 'translateX(0)' }],
        DURATION.gentle,
        k,
        { easing: EASE.outQuint },
      )
      play(
        arrow.value,
        props.calm
          ? [{ opacity: 0 }, { opacity: 1 }]
          : [
              { transform: 'translateX(-6px)', opacity: 0 },
              { transform: 'translateX(0)', opacity: 1 },
            ],
        DURATION.standard,
        k,
        { easing: EASE.outQuint, delay: 140 },
      )
    }
    if (phase === 'error') {
      play(
        arrow.value,
        props.calm
          ? [{ opacity: 0.4 }, { opacity: 1 }]
          : [
              { transform: 'translateX(0)' },
              { transform: 'translateX(-5px)', offset: 0.4 },
              { transform: 'translateX(0)' },
            ],
        DURATION.standard,
        k,
        { easing: EASE.outCubic },
      )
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
    <span class="flex items-center gap-sm">
      <span ref="text">{{ label }}</span>
      <span ref="arrow" class="pw-v3-arrow" :data-pressed="pressed && !calm">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M4 12h15m-6-6.5L19.5 12 13 18.5"
            stroke="currentColor"
            stroke-width="1.75"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </span>
    </span>
  </button>
</template>

<style scoped>
.pw-v3-arrow {
  display: flex;
  transition: transform calc(var(--duration-quick) * var(--k)) cubic-bezier(0, 0, 0.58, 1);
}
/* The press draws the arrow back. */
.pw-v3-arrow[data-pressed='true'] {
  transform: translateX(-3px);
}
</style>
