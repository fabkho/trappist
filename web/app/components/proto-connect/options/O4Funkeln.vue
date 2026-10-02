<script setup lang="ts">
import { DURATION, EASE, crossfade, pause, useMotion, type OptionProps } from '../-proto'

// 4 · Funkeln. The ink of the button runs together under the finger — the
// accent shrinks into the point you touched — and leaves it as a handful of
// the flyer's ✦: few, slow, rising towards her and going out as they settle.
// "Verbinden" rolls up and away, "Angefragt" rolls in from below. Her yes fills
// the pill again from its middle, three smaller ✦ rise off it, and the label
// rolls on to "Nachricht". Taking it back fills the pill and rolls the label
// back down, without a spark.
const props = defineProps<OptionProps>()
const m = useMotion(() => props.k)

const disc = useTemplateRef<HTMLElement>('disc')
const none = useTemplateRef<HTMLElement>('none')
const requested = useTemplateRef<HTMLElement>('requested')
const connected = useTemplateRef<HTMLElement>('connected')
const sparkX = useTemplateRef<HTMLElement[]>('sparkX')
const sparks = useTemplateRef<HTMLElement[]>('sparks')

interface Spark {
  /** Direction in degrees: 0 is right, −90 straight up. */
  angle: number
  distance: number
  size: number
  turn: number
  soft?: boolean
}

// Upwards, fanned, each a little further and later than the one before; two
// in the pale periwinkle, the rest in the accent.
const BURST: Spark[] = [
  { angle: -96, distance: 124, size: 18, turn: -24 },
  { angle: -128, distance: 96, size: 14, turn: 30 },
  { angle: -62, distance: 100, size: 15, turn: -32 },
  { angle: -154, distance: 70, size: 12, turn: 26, soft: true },
  { angle: -30, distance: 76, size: 12, turn: 36, soft: true },
  { angle: -172, distance: 104, size: 10, turn: -20 },
  { angle: -10, distance: 108, size: 10, turn: 22 },
]
// Her yes: three, small, off the middle of the pill.
const ANSWER: Spark[] = [
  { angle: -90, distance: 58, size: 14, turn: 24 },
  { angle: -130, distance: 50, size: 10, turn: -30 },
  { angle: -50, distance: 52, size: 11, turn: 30 },
]
const ALL = [...BURST, ...ANSWER]

const roll = 18
const rollOut = (el: HTMLElement | null, dir: 1 | -1, delay = 0) =>
  m.to(el, { opacity: 0, transform: `translateY(${-dir * roll}px)` }, DURATION.standard, { easing: EASE.outCubic, delay })
const rollIn = (el: HTMLElement | null, dir: 1 | -1, delay = 0) =>
  m.animate(
    el,
    [
      { opacity: 0, transform: `translateY(${dir * roll}px)` },
      { opacity: 1, transform: 'translateY(0)' },
    ],
    DURATION.gentle,
    { easing: EASE.outQuint, delay },
  )

function burst(set: Spark[], offset: number, x: number, y: number, delay: number, ms: number) {
  set.forEach((spark, i) => {
    const outer = sparkX.value?.[offset + i]
    const inner = sparks.value?.[offset + i]
    const rad = (spark.angle * Math.PI) / 180
    const dx = Math.cos(rad) * spark.distance
    const dy = Math.sin(rad) * spark.distance
    m.set(outer, { transform: `translate(${x}px, ${y}px)` })
    m.animate(
      outer,
      [
        { transform: `translate(${x}px, ${y}px)` },
        { transform: `translate(${x + dx}px, ${y + dy}px)`, offset: 0.7 },
        { transform: `translate(${x + dx}px, ${y + dy - 8}px)` },
      ],
      ms,
      { easing: EASE.outQuint, delay: delay + i * 45 },
    )
    m.animate(
      inner,
      [
        { opacity: 0, transform: 'scale(0.3) rotate(0deg)' },
        { opacity: 1, transform: `scale(1) rotate(${spark.turn * 0.5}deg)`, offset: 0.18 },
        { opacity: 1, transform: `scale(0.9) rotate(${spark.turn * 0.8}deg)`, offset: 0.55 },
        { opacity: 0, transform: `scale(0.6) rotate(${spark.turn}deg)` },
      ],
      ms,
      { easing: EASE.outCubic, delay: delay + i * 45 },
    )
  })
}

/** The disc centred on a point in the pill (px from its middle), at a scale. */
const discAt = (dx: number, dy: number, scale: number) => ({
  // Never quite 0: a singular matrix cannot be interpolated and would jump.
  transform: `translate(${dx}px, ${dy}px) scale(${Math.max(scale, 0.001)})`,
})

let step = 0
let lastTap = { dx: 0, dy: 0 }

watch(
  () => props.cue.n,
  async () => {
    const { kind } = props.cue
    if (kind === 'sent' || kind === 'ask' || kind === 'keep') return
    const id = ++step
    const live = () => id === step
    if (kind === 'reset') return m.clear()

    if (props.calm) {
      // A crossfade: the accent (the disc) fades instead of draining.
      const target = props.state === 'requested' ? 0 : 1
      m.set(disc.value, discAt(0, 0, 1))
      m.to(disc.value, { opacity: target }, DURATION.standard, { easing: EASE.out })
      crossfade(m, { accent: null, soft: null, none: none.value, requested: requested.value, connected: connected.value }, props.state)
      return
    }

    const g = props.stage.geo()
    const centre = { x: g.button.x + g.button.width / 2, y: g.button.y + g.button.height / 2 }

    if (kind === 'request') {
      const tap = g.tap
      lastTap = { dx: tap.x - centre.x, dy: tap.y - centre.y }
      // The ink runs together under the finger…
      m.set(disc.value, { ...discAt(lastTap.dx, lastTap.dy, 1), opacity: 1 })
      m.to(disc.value, discAt(lastTap.dx, lastTap.dy, 0), 640, { easing: EASE.outCubic })
      // …the label rolls up and away, "Angefragt" rolls in from below…
      rollOut(none.value, 1)
      rollIn(requested.value, 1, 200)
      // …and the ink leaves it as a few ✦, rising, slowing, going out.
      burst(BURST, 0, tap.x, tap.y, 140, 1300)
      return
    }

    if (kind === 'fail') {
      // The sparks go out at once; the ink comes back from where it went.
      for (const el of sparks.value ?? []) m.to(el, { opacity: 0 }, DURATION.quick, { easing: EASE.out })
      m.to(disc.value, discAt(lastTap.dx, lastTap.dy, 1), DURATION.gentle + 100, { easing: EASE.outCubic })
      rollOut(requested.value, -1)
      rollIn(none.value, -1, 120)
      return
    }

    if (kind === 'withdraw') {
      // The quiet way back: fills from the middle, rolls down, no spark.
      m.set(disc.value, discAt(0, 0, 0))
      m.to(disc.value, discAt(0, 0, 1), DURATION.gentle + 150, { easing: EASE.outCubic, delay: 80 })
      rollOut(requested.value, -1)
      rollIn(none.value, -1, 160)
      return
    }

    if (kind === 'accept') {
      m.set(disc.value, discAt(0, 0, 0))
      m.to(disc.value, discAt(0, 0, 1), DURATION.gentle + 250, { easing: EASE.outCubic })
      rollOut(requested.value, 1)
      rollIn(connected.value, 1, 180)
      await pause(160, props.k)
      if (!live()) return
      burst(ANSWER, BURST.length, centre.x, centre.y - 10, 0, 1100)
    }
  },
)
</script>

<template>
  <span class="pc-pill">
    <span class="pc-fill bg-surface-high" />
    <span ref="disc" class="o4-disc bg-accent" />
    <span class="pc-ink" :data-on="pressed" />
    <span ref="none" class="pc-label text-on-accent">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M12 20.2s-7.6-4.4-7.6-10.1A4.3 4.3 0 0 1 12 7.5a4.3 4.3 0 0 1 7.6 2.6c0 5.7-7.6 10.1-7.6 10.1Z" />
      </svg>
      Verbinden
    </span>
    <span ref="requested" class="pc-label pc-off text-ink-faint">Angefragt</span>
    <span ref="connected" class="pc-label pc-off text-on-accent">Nachricht</span>
  </span>

  <Teleport defer :to="stage.sky">
    <span v-for="(spark, i) in ALL" :key="i" ref="sparkX" class="pc-fly">
      <span
        ref="sparks"
        class="o4-spark pc-off"
        :class="spark.soft ? 'text-accent-soft' : 'text-accent'"
        :style="{ '--s': `${spark.size}px` }"
      >
        <SparkleMark :size="spark.size" />
      </span>
    </span>
  </Teleport>
</template>

<style scoped>
/* The accent as a disc, larger than the pill's diagonal: at scale 1 it covers
   the pill from wherever it is centred, at 0 it has run into one point. */
.o4-disc {
  position: absolute;
  left: 50%;
  top: 50%;
  width: calc(2 * 380px);
  height: calc(2 * 380px);
  margin: -380px 0 0 -380px;
  border-radius: 50%;
  will-change: transform;
}
/* Centred on its point. */
.o4-spark {
  position: absolute;
  left: calc(var(--s) / -2);
  top: calc(var(--s) / -2);
  display: flex;
}
</style>
