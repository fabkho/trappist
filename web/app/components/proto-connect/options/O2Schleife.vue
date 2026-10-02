<script setup lang="ts">
import { DURATION, EASE, crossfade, pause, settleIn, useMotion, type OptionProps } from '../-proto'

// 2 · Schleife. The button is wrapped like a present: on the tap a ribbon
// runs round the pill from the bottom, both ways, meets at the top and ties
// itself into the flyer's bow; then the ribbon is drawn into the knot and only
// the bow stays, sitting on the button's top edge. Her yes pulls the two ends:
// the loops tighten, the tails run longer, the ribbon goes round once more —
// and the button fills. Asking to take it back loosens the bow; taking it back
// unties it.
const props = defineProps<OptionProps>()
const m = useMotion(() => props.k)

const accent = useTemplateRef<HTMLElement>('accent')
const soft = useTemplateRef<HTMLElement>('soft')
const none = useTemplateRef<HTMLElement>('none')
const requested = useTemplateRef<HTMLElement>('requested')
const connected = useTemplateRef<HTMLElement>('connected')

const wrap = useTemplateRef<SVGSVGElement>('wrap')
const strandL = useTemplateRef<SVGPathElement>('strandL')
const strandR = useTemplateRef<SVGPathElement>('strandR')
const outL = useTemplateRef<SVGPathElement>('outL')
const outR = useTemplateRef<SVGPathElement>('outR')
const bow = useTemplateRef<SVGSVGElement>('bow')
const loops = useTemplateRef<SVGGElement>('loops')
const tails = useTemplateRef<SVGGElement>('tails')
const knot = useTemplateRef<SVGCircleElement>('knot')
const loopL = useTemplateRef<SVGPathElement>('loopL')
const loopR = useTemplateRef<SVGPathElement>('loopR')
const tailL = useTemplateRef<SVGPathElement>('tailL')
const tailR = useTemplateRef<SVGPathElement>('tailR')
const loopPaths = { get value() { return [loopL.value, loopR.value] } }
const tailPaths = { get value() { return [tailL.value, tailR.value] } }

const layers = () => ({
  accent: accent.value,
  soft: soft.value,
  none: none.value,
  requested: requested.value,
  connected: connected.value,
})

/** The pill's outline, in screen pixels: two halves from the bottom middle round to the top middle. */
const BOW = 44
const SCALE = BOW / 40
const shape = ref({ left: '', right: '', outLeft: '', outRight: '', knot: { x: 0, y: 0 } })
function measure() {
  const { button: b } = props.stage.geo()
  const r = b.height / 2
  const mid = b.x + b.width / 2
  const top = b.y
  const bottom = b.y + b.height
  const L = b.x + r
  const R = b.x + b.width - r
  shape.value = {
    left: `M${mid} ${bottom}H${L}A${r} ${r} 0 0 1 ${L} ${top}H${mid}`,
    right: `M${mid} ${bottom}H${R}A${r} ${r} 0 0 0 ${R} ${top}H${mid}`,
    outLeft: `M${mid} ${top}H${L}A${r} ${r} 0 0 0 ${L} ${bottom}H${mid}`,
    outRight: `M${mid} ${top}H${R}A${r} ${r} 0 0 1 ${R} ${bottom}H${mid}`,
    // The knot just above the pill's top edge, so the tails stay clear of the label.
    knot: { x: mid, y: top - 2 },
  }
}

function draw(el: Element | null | undefined, ms: number, delay = 0, easing: string = EASE.outCubic) {
  return m.animate(el, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], ms, { easing, delay })
}
function undraw(el: Element | null | undefined, ms: number, delay = 0) {
  return m.to(el, { strokeDashoffset: 1 }, ms, { easing: EASE.outCubic, delay })
}
/** The bow comes undone from wherever it got to. */
function untie(ms: number) {
  m.to(knot.value, { opacity: 0, transform: 'scale(0.4)' }, DURATION.quick)
  m.to(bow.value, { fillOpacity: 0 }, DURATION.standard, { easing: EASE.out })
  for (const el of loopPaths.value ?? []) undraw(el, ms)
  for (const el of tailPaths.value ?? []) undraw(el, ms * 0.7)
  for (const el of [strandL.value, strandR.value, outL.value, outR.value]) m.to(el, { opacity: 0 }, DURATION.exit)
  m.to(loops.value, { opacity: 1, transform: 'scale(1)' }, ms, { easing: EASE.outCubic })
  m.to(tails.value, { transform: 'scale(1)' }, ms, { easing: EASE.outCubic })
}

let step = 0

watch(
  () => props.cue.n,
  async () => {
    const { kind } = props.cue
    if (kind === 'sent') return
    const id = ++step
    const live = () => id === step
    if (kind === 'reset') return m.clear()

    if (props.calm) {
      crossfade(m, layers(), props.state)
      // The bow without the tying: it is simply there, and simply gone.
      if (kind === 'request' || kind === 'accept') {
        measure()
        for (const el of [...(loopPaths.value ?? []), ...(tailPaths.value ?? [])]) m.set(el, { strokeDashoffset: 0 })
        m.set(knot.value, { opacity: 1, transform: 'scale(1)' })
        m.set(bow.value, { fillOpacity: 1 })
        m.to(wrap.value, { opacity: 1 }, DURATION.standard, { easing: EASE.out })
      }
      if (kind === 'fail' || kind === 'withdraw') m.to(wrap.value, { opacity: 0 }, DURATION.exit, { easing: EASE.in })
      return
    }

    if (kind === 'request') {
      measure()
      await nextTick()
      if (!live()) return
      m.set(wrap.value, { opacity: 1 })
      m.set(bow.value, { fillOpacity: 0 })
      m.set(knot.value, { opacity: 0, transform: 'scale(0.4)' })
      for (const el of [...(loopPaths.value ?? []), ...(tailPaths.value ?? [])]) m.set(el, { strokeDashoffset: 1 })
      for (const el of [strandL.value, strandR.value]) m.set(el, { opacity: 1, strokeDashoffset: 1 })
      // The ribbon runs round the pill from the bottom, both ways…
      draw(strandL.value, 420)
      draw(strandR.value, 420)
      // …the button goes quiet under it…
      m.to(none.value, { opacity: 0 }, DURATION.exit, { easing: EASE.in })
      m.to(accent.value, { opacity: 0 }, DURATION.standard, { easing: EASE.out, delay: 80 })
      m.to(soft.value, { opacity: 1 }, DURATION.standard, { easing: EASE.out, delay: 40 })
      settleIn(m, requested.value, 220)
      // …and ties itself: loops, then tails, then the knot pulls it together.
      for (const el of loopPaths.value ?? []) draw(el, 560, 300)
      for (const el of tailPaths.value ?? []) draw(el, 380, 560)
      m.to(knot.value, { opacity: 1, transform: 'scale(1)' }, DURATION.standard, { easing: EASE.outCubic, delay: 640 })
      m.to(bow.value, { fillOpacity: 1 }, DURATION.gentle, { easing: EASE.out, delay: 620 })
      await pause(900, props.k)
      if (!live()) return
      // The ribbon is drawn into the knot; the bow stays on the button.
      for (const el of [strandL.value, strandR.value]) {
        m.to(el, { strokeDashoffset: -1 }, 520, { easing: EASE.outCubic })
      }
      return
    }

    if (kind === 'fail') {
      untie(DURATION.gentle)
      crossfade(m, layers(), 'none', 120)
      return
    }

    if (kind === 'ask') {
      // "Wirklich?" — the bow loosens a little.
      m.to(loops.value, { opacity: 0.55, transform: 'scale(0.94)' }, DURATION.standard, { easing: EASE.outCubic })
      m.to(tails.value, { transform: 'scale(1, 0.9)' }, DURATION.standard, { easing: EASE.outCubic })
      return
    }
    if (kind === 'keep') {
      m.to(loops.value, { opacity: 1, transform: 'scale(1)' }, DURATION.standard, { easing: EASE.outCubic })
      m.to(tails.value, { transform: 'scale(1)' }, DURATION.standard, { easing: EASE.outCubic })
      return
    }

    if (kind === 'withdraw') {
      untie(DURATION.gentle + 250)
      crossfade(m, layers(), 'none', 160)
      return
    }

    if (kind === 'accept') {
      measure()
      m.to(loops.value, { opacity: 1, transform: 'scale(1)' }, DURATION.quick)
      await pause(DURATION.quick, props.k)
      if (!live()) return
      // The two ends are pulled: loops tighten, tails run longer, the knot sits.
      m.animate(
        loops.value,
        [
          { opacity: 1, transform: 'scale(1, 1)' },
          { opacity: 1, transform: 'scale(0.86, 0.9)', offset: 0.45 },
          { opacity: 1, transform: 'scale(0.92, 0.94)' },
        ],
        DURATION.gentle + 150,
        { easing: EASE.outCubic },
      )
      m.animate(tails.value, [{ transform: 'scale(1, 1)' }, { transform: 'scale(1.06, 1.22)' }], DURATION.gentle, {
        easing: EASE.outQuint,
        delay: 60,
      })
      m.animate(knot.value, [{ transform: 'scale(1)' }, { transform: 'scale(0.8)' }], DURATION.standard, {
        easing: EASE.outCubic,
        delay: 60,
      })
      // The ribbon goes round once more, and the fill takes it.
      for (const el of [outL.value, outR.value]) {
        m.set(el, { opacity: 1, strokeDashoffset: 1 })
        draw(el, 520, 120, EASE.outQuint)
        m.to(el, { opacity: 0 }, DURATION.gentle, { easing: EASE.out, delay: 640 })
      }
      m.to(requested.value, { opacity: 0 }, DURATION.exit, { easing: EASE.in, delay: 60 })
      m.to(accent.value, { opacity: 1 }, DURATION.standard, { easing: EASE.out, delay: 220 })
      m.to(soft.value, { opacity: 0 }, DURATION.standard, { easing: EASE.out, delay: 320 })
      settleIn(m, connected.value, 300)
    }
  },
)
</script>

<template>
  <span class="pc-pill">
    <span ref="soft" class="pc-fill pc-off bg-surface-high" />
    <span ref="accent" class="pc-fill bg-accent" />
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
    <svg ref="wrap" class="o2-sky pc-off" width="393" height="852" viewBox="0 0 393 852" fill="none">
      <!-- The ribbon round the pill: in from the bottom, out from the knot. -->
      <g class="stroke-accent" stroke-width="1.5" stroke-linecap="round">
        <path ref="strandL" class="o2-stroke pc-off" :d="shape.left" pathLength="1" />
        <path ref="strandR" class="o2-stroke pc-off" :d="shape.right" pathLength="1" />
        <path ref="outL" class="o2-stroke pc-off" :d="shape.outLeft" pathLength="1" />
        <path ref="outR" class="o2-stroke pc-off" :d="shape.outRight" pathLength="1" />
      </g>
      <!-- BowMark's paths, the knot on the pill's top edge. -->
      <svg
        ref="bow"
        class="o2-bow"
        :x="shape.knot.x - 20 * SCALE"
        :y="shape.knot.y - 14.8 * SCALE"
        :width="BOW"
        :height="28 * SCALE"
        viewBox="0 0 40 28"
      >
        <g class="stroke-accent" :stroke-width="1.5 / SCALE" stroke-linejoin="round" stroke-linecap="round">
          <g ref="tails" class="o2-origin">
            <path
              ref="tailL"
              class="o2-stroke fill-accent-soft"
              d="M19 17c-.8 3.6-2.8 6.8-6 9.8 2-.4 3.6-1.2 4.8-2.6 1.2-2.2 1.9-4.6 2.2-7Z"
              pathLength="1"
            />
            <path
              ref="tailR"
              class="o2-stroke fill-accent-soft"
              d="M21 17c.8 3.6 2.8 6.8 6 9.8-2-.4-3.6-1.2-4.8-2.6-1.2-2.2-1.9-4.6-2.2-7Z"
              pathLength="1"
            />
          </g>
          <g ref="loops" class="o2-origin">
            <path
              ref="loopL"
              class="o2-stroke fill-accent-soft"
              d="M18 13.2C14.6 8.4 8.4 5.2 4.8 7.6 1.4 9.9 2.6 15 6.8 16.6c3.8 1.4 8.6.4 11.6-1.2Z"
              pathLength="1"
            />
            <path
              ref="loopR"
              class="o2-stroke fill-accent-soft"
              d="M22 13.2C25.4 8.4 31.6 5.2 35.2 7.6c3.4 2.3 2.2 7.4-2 9-3.8 1.4-8.6.4-11.6-1.2Z"
              pathLength="1"
            />
          </g>
          <circle ref="knot" class="o2-origin o2-knot fill-accent-soft" cx="20" cy="14.8" r="2.6" />
        </g>
      </svg>
    </svg>
  </Teleport>
</template>

<style scoped>
.o2-sky {
  position: absolute;
  inset: 0;
  overflow: visible;
}
.o2-bow {
  overflow: visible;
  fill-opacity: 0;
}
.o2-stroke {
  stroke-dasharray: 1 1;
  stroke-dashoffset: 1;
}
.o2-origin {
  transform-box: view-box;
  transform-origin: 20px 14.8px;
}
.o2-knot {
  opacity: 0;
}
</style>
