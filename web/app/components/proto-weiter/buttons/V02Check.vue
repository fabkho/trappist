<script setup lang="ts">
import { DURATION, EASE, play, settle, shake, type WeiterProps } from '../-proto'

// 2 · Häkchen. The label leaves upwards, a thin ring turns while saving; when
// the save lands the ring closes into a circle and a check draws itself in.
// The step only slides once the check is there. The new label rises in from
// below, so the button reads as a little sequence: Weiter → ✓ → Weiter.
const props = defineProps<WeiterProps>()
const root = useTemplateRef<HTMLElement>('root')
const text = useTemplateRef<HTMLElement>('text')
const ring = useTemplateRef<HTMLElement>('ring')
const mark = useTemplateRef<SVGElement>('mark')
const circle = useTemplateRef<SVGCircleElement>('circle')
const tick = useTemplateRef<SVGPathElement>('tick')

const CIRCLE = 2 * Math.PI * 10
const TICK = 14

function labelOut() {
  play(
    text.value,
    props.calm
      ? [{ opacity: 1 }, { opacity: 0 }]
      : [
          { opacity: 1, transform: 'translateY(0)' },
          { opacity: 0, transform: 'translateY(-14px)' },
        ],
    DURATION.exit,
    props.k,
    { easing: EASE.in },
  )
}
function labelIn(from: 'below' | 'above') {
  const y = from === 'below' ? '14px' : '-14px'
  play(
    text.value,
    props.calm
      ? [{ opacity: 0, transform: 'none' }, { opacity: 1, transform: 'none' }]
      : [
          { opacity: 0, transform: `translateY(${y})` },
          { opacity: 1, transform: 'translateY(0)' },
        ],
    DURATION.standard,
    props.k,
    { easing: EASE.outQuint },
  )
}

watch(
  () => props.phase,
  (phase, before) => {
    const k = props.k
    if (phase === 'idle') settle(root.value)
    if (phase === 'saving') {
      labelOut()
      play(ring.value, [{ opacity: 0 }, { opacity: 1 }], DURATION.standard, k, { delay: 80 })
    }
    if (phase === 'success') {
      play(ring.value, [{ opacity: 1 }, { opacity: 0 }], DURATION.quick, k)
      if (props.calm) {
        play(circle.value, [{ strokeDashoffset: 0 }, { strokeDashoffset: 0 }], 1, k)
        play(tick.value, [{ strokeDashoffset: 0 }, { strokeDashoffset: 0 }], 1, k)
        play(mark.value, [{ opacity: 0 }, { opacity: 1 }], DURATION.standard, k)
      } else {
        play(mark.value, [{ opacity: 1 }, { opacity: 1 }], 1, k)
        play(circle.value, [{ strokeDashoffset: CIRCLE }, { strokeDashoffset: 0 }], DURATION.standard, k, {
          easing: EASE.outCubic,
        })
        play(tick.value, [{ strokeDashoffset: TICK }, { strokeDashoffset: 0 }], DURATION.standard, k, {
          easing: EASE.outCubic,
          delay: 160,
        })
      }
    }
    if (phase === 'arrived') {
      play(mark.value, [{ opacity: 1 }, { opacity: 0 }], DURATION.quick, k)
      labelIn('below')
    }
    if (phase === 'error' && before === 'saving') {
      play(ring.value, [{ opacity: 1 }, { opacity: 0 }], DURATION.quick, k)
      labelIn('above')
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

    <span ref="ring" class="pw-layer opacity-0">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" class="pw-spin" aria-hidden="true">
        <circle cx="12" cy="12" r="10" stroke="currentColor" stroke-opacity="0.25" stroke-width="1.5" />
        <path d="M22 12A10 10 0 0 0 12 2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
      </svg>
    </span>

    <span class="pw-layer">
      <svg ref="mark" width="24" height="24" viewBox="0 0 24 24" fill="none" class="opacity-0" aria-hidden="true">
        <circle
          ref="circle"
          cx="12"
          cy="12"
          r="10"
          stroke="currentColor"
          stroke-width="1.5"
          :stroke-dasharray="CIRCLE"
          :stroke-dashoffset="CIRCLE"
          transform="rotate(-90 12 12)"
        />
        <path
          ref="tick"
          d="m7.6 12.4 3 3 5.8-6.6"
          stroke="currentColor"
          stroke-width="1.75"
          stroke-linecap="round"
          stroke-linejoin="round"
          :stroke-dasharray="TICK"
          :stroke-dashoffset="TICK"
        />
      </svg>
    </span>
  </button>
</template>
