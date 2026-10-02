<script setup lang="ts">
import { DURATION, EASE, play, settle, shake, type WeiterProps } from '../-proto'

// 7 · Schimmer. The label stays put and a soft band of light passes over the
// button while it saves, like light over a page that is turned in the sun.
// The last pass is quicker and brighter when the save lands. Note: MOTION.md
// rules out skeleton shimmer and DESIGN.md gradients and glow; this is here to
// see that idea at its quietest, not as a recommendation.
const props = defineProps<WeiterProps>()
const root = useTemplateRef<HTMLElement>('root')
const band = useTemplateRef<HTMLElement>('band')
const text = useTemplateRef<HTMLElement>('text')

let sweep: Animation | undefined

watch(
  () => props.phase,
  (phase) => {
    const k = props.k
    sweep?.cancel()
    if (phase === 'idle') settle(root.value)
    if (phase === 'saving') {
      if (props.calm) {
        play(text.value, [{ opacity: 1 }, { opacity: 0.6 }], DURATION.standard, k)
        return
      }
      play(text.value, [{ opacity: 1 }, { opacity: 0.85 }], DURATION.standard, k)
      sweep = band.value?.animate(
        [
          { transform: 'translateX(-140%) skewX(-20deg)', opacity: 0.7 },
          { transform: 'translateX(340%) skewX(-20deg)', opacity: 0.7 },
        ],
        { duration: 1150 * k, delay: 60 * k, iterations: Infinity, easing: 'cubic-bezier(0.45, 0, 0.35, 1)' },
      )
    }
    if (phase === 'success') {
      play(text.value, [{ opacity: props.calm ? 0.6 : 0.85 }, { opacity: 1 }], DURATION.standard, k)
      if (props.calm) return
      play(
        band.value,
        [
          { transform: 'translateX(-140%) skewX(-20deg)', opacity: 1 },
          { transform: 'translateX(340%) skewX(-20deg)', opacity: 1 },
        ],
        520,
        k,
        { easing: EASE.outCubic },
      )
    }
    if (phase === 'error') {
      play(text.value, [{ opacity: props.calm ? 0.6 : 0.85 }, { opacity: 1 }], DURATION.standard, k)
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
    <span ref="band" class="pw-v7-band" />
    <span class="pw-press" :data-on="pressed" />
    <span ref="text" class="relative">{{ label }}</span>
  </button>
</template>

<style scoped>
.pw-v7-band {
  position: absolute;
  top: -10%;
  bottom: -10%;
  left: 0;
  width: 34%;
  background: linear-gradient(
    90deg,
    transparent,
    color-mix(in srgb, var(--color-on-accent) 26%, transparent),
    transparent
  );
  transform: translateX(-140%) skewX(-20deg);
  pointer-events: none;
}
</style>
