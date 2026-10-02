<script setup lang="ts">
import { DURATION, EASE, play, settle, shake, useProtoSettings, type WeiterProps } from '../-proto'

// 4 · Füllstand. The button is a small progress bar while it saves: a lighter
// band fills it from the left, quickly at first and ever slower, so a slow save
// never looks finished. When the save lands the band completes, and the
// segment in the progress bar at the top fills in the same gesture. A refused
// save drains the band back out.
const props = defineProps<WeiterProps>()
const settings = useProtoSettings()
const root = useTemplateRef<HTMLElement>('root')
const fill = useTemplateRef<HTMLElement>('fill')

let filling: Animation | undefined

function current() {
  if (!fill.value) return 'translateX(-100%)'
  return getComputedStyle(fill.value).transform
}

watch(
  () => props.phase,
  (phase) => {
    const k = props.k
    if (phase === 'idle') settle(root.value)
    if (phase === 'saving') {
      if (props.calm) {
        play(fill.value, [{ transform: 'none', opacity: 0 }, { transform: 'none', opacity: 1 }], DURATION.standard, k)
        return
      }
      // Never reaches the end by itself: easeOutQuint towards 88 %, over a
      // little more than the save is expected to take.
      const expected = settings.slow.value ? 2000 : 600
      filling = play(
        fill.value,
        [{ transform: 'translateX(-100%)' }, { transform: 'translateX(-12%)' }],
        expected * 1.5,
        k,
        { easing: EASE.outQuint },
      )
    }
    if (phase === 'success' && !props.calm) {
      const from = current()
      filling?.cancel()
      play(fill.value, [{ transform: from }, { transform: 'translateX(0)' }], DURATION.standard, k, {
        easing: EASE.outCubic,
      })
    }
    if (phase === 'advancing') {
      play(fill.value, [{ opacity: 1 }, { opacity: 0 }], DURATION.standard, k, { easing: EASE.out, delay: 120 })
    }
    if (phase === 'error') {
      if (props.calm) {
        play(fill.value, [{ transform: 'none', opacity: 1 }, { transform: 'none', opacity: 0 }], DURATION.standard, k)
        return
      }
      const from = current()
      filling?.cancel()
      play(fill.value, [{ transform: from }, { transform: 'translateX(-100%)' }], DURATION.gentle, k, {
        easing: EASE.outQuint,
      })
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
    <span ref="fill" class="pw-v4-fill" />
    <span class="pw-press" :data-on="pressed" />
    <span class="relative">{{ label }}</span>
  </button>
</template>

<style scoped>
/* A lighter shade of the accent: the label stays on accent either way. */
.pw-v4-fill {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: color-mix(in srgb, var(--color-on-accent) 18%, transparent);
  transform: translateX(-100%);
  pointer-events: none;
}
</style>
