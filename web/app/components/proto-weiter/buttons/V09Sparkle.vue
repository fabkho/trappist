<script setup lang="ts">
import { DURATION, EASE, play, settle, shake, type WeiterProps } from '../-proto'
import ProtoSpinner from '../ProtoSpinner.vue'

// 9 · Funkeln. Saving is the usual spinner. When the save lands the spinner
// turns into the flyer's ✦ and six small ✦ fly out of it, each a little
// further and later than the last, and go out like sparks. Only on success,
// so it means "angekommen" — never decoration.
const props = defineProps<WeiterProps>()
const root = useTemplateRef<HTMLElement>('root')
const text = useTemplateRef<HTMLElement>('text')
const spinner = useTemplateRef<HTMLElement>('spinner')
const star = useTemplateRef<HTMLElement>('star')
const sparks = useTemplateRef<HTMLElement[]>('sparks')

// Where each spark lands, in px from the middle, inner ones first; wide rather than tall, so
// the burst stays inside the 50-high pill. Sizes vary like the flyer's.
const SPARKS = [
  { x: -30, y: -15, size: 8, turn: -25 },
  { x: 34, y: 14, size: 9, turn: 35 },
  { x: -64, y: 13, size: 10, turn: 30 },
  { x: 70, y: -14, size: 11, turn: -30 },
  { x: -104, y: -8, size: 9, turn: -40 },
  { x: 110, y: 9, size: 8, turn: 45 },
]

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
      play(spinner.value, [{ opacity: 1 }, { opacity: 0 }], DURATION.quick, k)
      if (props.calm) {
        play(star.value, [{ opacity: 0 }, { opacity: 1 }], DURATION.standard, k)
        return
      }
      play(
        star.value,
        [
          { opacity: 0, transform: 'scale(0.4) rotate(-45deg)' },
          { opacity: 1, transform: 'scale(1) rotate(0deg)' },
        ],
        DURATION.standard,
        k,
        { easing: EASE.outCubic },
      )
      sparks.value?.forEach((spark, index) => {
        const { x, y, turn } = SPARKS[index]!
        play(
          spark,
          [
            { opacity: 0, transform: 'translate(0, 0) scale(0.2) rotate(0deg)' },
            { opacity: 1, transform: `translate(${x * 0.55}px, ${y * 0.55}px) scale(1) rotate(${turn / 2}deg)`, offset: 0.35 },
            { opacity: 0, transform: `translate(${x}px, ${y}px) scale(0.3) rotate(${turn}deg)` },
          ],
          DURATION.gentle + 150,
          k,
          { easing: EASE.outCubic, delay: 60 + index * 40 },
        )
      })
    }
    if (phase === 'arrived') {
      play(star.value, [{ opacity: 1 }, { opacity: 0 }], DURATION.quick, k)
      play(text.value, [{ opacity: 0 }, { opacity: 1 }], DURATION.standard, k, { delay: 60 })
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
    <span class="pw-layer">
      <span ref="star" class="flex opacity-0"><SparkleMark :size="18" /></span>
    </span>
    <span class="pw-layer">
      <span
        v-for="(spark, index) in SPARKS"
        :key="index"
        ref="sparks"
        class="absolute flex opacity-0"
      >
        <SparkleMark :size="spark.size" />
      </span>
    </span>
  </button>
</template>
