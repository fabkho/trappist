<script setup lang="ts">
import { DURATION, EASE, play, settle, shake, type WeiterProps } from '../-proto'

// 8 · Tinte. The finger is a drop of ink: a circle of accentSoft spreads from
// exactly where she touched, and soft rings keep leaving that point while the
// save runs. When it lands the ink runs out of the button over the whole page,
// lightly, and dries away while the next step slides in.
const props = defineProps<WeiterProps>()
const root = useTemplateRef<HTMLElement>('root')
const ink = useTemplateRef<HTMLElement>('ink')
const drop = useTemplateRef<HTMLElement>('drop')
const wash = useTemplateRef<HTMLElement>('wash')
const text = useTemplateRef<HTMLElement>('text')

const point = computed(() => {
  const width = props.origin?.width ?? 353
  const height = props.origin?.height ?? 50
  const tap = props.tap ?? { x: width / 2, y: height / 2 }
  // Far enough to reach the farthest corner of the button.
  const radius = Math.hypot(Math.max(tap.x, width - tap.x), Math.max(tap.y, height - tap.y))
  return { ...tap, radius }
})
const inkStyle = computed(() => ({
  left: `${point.value.x - point.value.radius}px`,
  top: `${point.value.y - point.value.radius}px`,
  width: `${point.value.radius * 2}px`,
  height: `${point.value.radius * 2}px`,
}))
// The wash is fixed to the phone screen: it starts at the same point there.
const WASH = 1000
const washStyle = computed(() => ({
  left: `${(props.origin?.x ?? 20) + point.value.x - WASH}px`,
  top: `${(props.origin?.y ?? 700) + point.value.y - WASH}px`,
  width: `${WASH * 2}px`,
  height: `${WASH * 2}px`,
}))

let spreading = false
let rings: Animation | undefined

function spread() {
  if (props.calm || spreading) return
  spreading = true
  play(
    ink.value,
    [
      { transform: 'scale(0)', opacity: 0.5 },
      { transform: 'scale(1)', opacity: 0.24 },
    ],
    DURATION.gentle + 150,
    props.k,
    { easing: EASE.outQuint },
  )
}

watch(
  () => props.pressed,
  (pressed) => {
    if (pressed) spread()
  },
)

watch(
  () => props.phase,
  (phase) => {
    const k = props.k
    rings?.cancel()
    if (phase === 'idle') {
      settle(root.value)
      spreading = false
    }
    if (phase === 'saving') {
      if (props.calm) {
        play(text.value, [{ opacity: 1 }, { opacity: 0.6 }], DURATION.standard, k)
        return
      }
      spread()
      rings = drop.value?.animate(
        [
          { transform: 'scale(0.15)', opacity: 0.35 },
          { transform: 'scale(1)', opacity: 0 },
        ],
        { duration: 1100 * k, delay: 250 * k, iterations: Infinity, easing: EASE.outCubic, fill: 'backwards' },
      )
    }
    if (phase === 'success') {
      if (props.calm) {
        play(text.value, [{ opacity: 0.6 }, { opacity: 1 }], DURATION.standard, k)
        return
      }
      play(
        wash.value,
        [
          { transform: 'scale(0)', opacity: 0.6 },
          { transform: 'scale(1)', opacity: 0.6 },
        ],
        DURATION.gentle * 2,
        k,
        { easing: EASE.outQuint },
      )
    }
    if (phase === 'advancing' && !props.calm) {
      play(wash.value, [{ opacity: 0.6 }, { opacity: 0 }], DURATION.gentle, k, {
        easing: EASE.out,
        delay: 60,
      })
      play(ink.value, [{ opacity: 0.24 }, { opacity: 0 }], DURATION.gentle, k, { easing: EASE.out })
    }
    if (phase === 'error') {
      if (props.calm) {
        play(text.value, [{ opacity: 0.6 }, { opacity: 1 }], DURATION.standard, k)
        return
      }
      // The ink is taken back: it pulls in to where it came from.
      play(
        ink.value,
        [
          { transform: 'scale(1)', opacity: 0.24 },
          { transform: 'scale(0)', opacity: 0 },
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
  <div ref="root">
    <span ref="wash" class="pw-v8-wash" :style="washStyle" />
    <button type="button" class="pw-btn" :aria-busy="phase === 'saving'" data-testid="protoWeiter.next">
      <span ref="ink" class="pw-v8-ink" :style="inkStyle" />
      <span ref="drop" class="pw-v8-ink pw-v8-drop" :style="inkStyle" />
      <span class="pw-press" :data-on="pressed && calm" />
      <span ref="text" class="relative">{{ label }}</span>
    </button>
  </div>
</template>

<style scoped>
.pw-v8-ink {
  position: absolute;
  border-radius: 50%;
  background: var(--color-accent-soft);
  opacity: 0;
  transform: scale(0);
  pointer-events: none;
}
.pw-v8-wash {
  position: fixed;
  border-radius: 50%;
  background: var(--color-accent-soft);
  opacity: 0;
  transform: scale(0);
  pointer-events: none;
}
</style>
