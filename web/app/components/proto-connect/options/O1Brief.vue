<script setup lang="ts">
import {
  DURATION,
  EASE,
  crossfade,
  pause,
  pop,
  settleIn,
  useMotion,
  within,
  type OptionProps,
} from '../-proto'

// 1 · Brief abschicken. The heart in the button folds into a small letter, the
// letter lifts out of the button and travels up to her face, and is gone into
// it (her face answers with the Pop). Underneath, the button goes quiet and
// "Angefragt" settles in. Her yes is a letter coming back down: it lands in the
// button and the button fills under it — "Nachricht". Taking the request back
// fetches the letter back from her, slower, and it folds into the heart again.
const props = defineProps<OptionProps>()
const m = useMotion(() => props.k)

const pill = useTemplateRef<HTMLElement>('pill')
const accent = useTemplateRef<HTMLElement>('accent')
const soft = useTemplateRef<HTMLElement>('soft')
const none = useTemplateRef<HTMLElement>('none')
const requested = useTemplateRef<HTMLElement>('requested')
const connected = useTemplateRef<HTMLElement>('connected')
const heart = useTemplateRef<HTMLElement>('heart')
const flyX = useTemplateRef<HTMLElement>('flyX')
const flyY = useTemplateRef<HTMLElement>('flyY')
const letter = useTemplateRef<HTMLElement>('letter')
const tilt = useTemplateRef<SVGSVGElement>('tilt')

const layers = () => ({
  accent: accent.value,
  soft: soft.value,
  none: none.value,
  requested: requested.value,
  connected: connected.value,
})

/** The letter in the button, where the heart was: no bigger than the heart. */
const SMALL = 0.7
const FOLDED = { opacity: 0, transform: 'scale(0.55, 0.3)' }
const OPEN = { opacity: 1, transform: 'scale(1, 1)' }

/** Where the heart sits, in screen pixels. */
function heartPoint() {
  const g = props.stage.geo()
  const box = within(heart.value, pill.value, props.stage.scale())
  return { x: g.button.x + box.x + box.width / 2, y: g.button.y + box.y + box.height / 2 }
}
/** Where a letter goes into her face: low on its right, like a stamp on a card. */
function facePoint() {
  const { avatar } = props.stage.geo()
  return { x: avatar.x + avatar.r * 0.62, y: avatar.y + avatar.r * 0.5 }
}
function place(point: { x: number; y: number }) {
  m.set(flyX.value, { transform: `translateX(${point.x}px)` })
  m.set(flyY.value, { transform: `translateY(${point.y}px)` })
}
/** The flight: across on easeOutCubic, up on easeOutQuint — so it rises first, then leans in. */
function fly(point: { x: number; y: number }, ms: number, delay = 0) {
  m.to(flyX.value, { transform: `translateX(${point.x}px)` }, ms, { easing: EASE.outCubic, delay })
  m.to(flyY.value, { transform: `translateY(${point.y}px)` }, ms, { easing: EASE.outQuint, delay })
}

let step = 0

watch(
  () => props.cue.n,
  async () => {
    const { kind } = props.cue
    // The server's yes and the question in between change nothing here.
    if (kind === 'sent' || kind === 'ask' || kind === 'keep') return
    const id = ++step
    const live = () => id === step
    if (kind === 'reset') return m.clear()
    if (props.calm) {
      crossfade(m, layers(), props.state)
      if (props.state === 'none') m.to(heart.value, OPEN, DURATION.standard, { easing: EASE.out })
      return
    }

    if (kind === 'request') {
      const from = heartPoint()
      place(from)
      m.set(tilt.value, { transform: `rotate(0deg) scale(${SMALL})` })
      // Fold: the heart flattens away, the letter opens out of the same spot.
      m.to(heart.value, FOLDED, 180, { easing: EASE.out })
      m.animate(letter.value, [{ opacity: 0, transform: 'scale(0.5)' }, { opacity: 1, transform: 'scale(1)' }], 220, {
        delay: 70,
      })
      m.animate(tilt.value, [{ transform: `rotate(0deg) scale(${SMALL})` }, { transform: `rotate(-8deg) scale(${SMALL})` }], 220, {
        delay: 70,
      })
      await pause(300, props.k)
      if (!live()) return
      // Lift off; the button goes quiet under it, "Angefragt" settles in.
      fly(facePoint(), 760)
      m.animate(
        tilt.value,
        [
          { transform: `rotate(-8deg) scale(${SMALL})` },
          { transform: 'rotate(5deg) scale(1)', offset: 0.45 },
          { transform: 'rotate(0deg) scale(0.85)' },
        ],
        760,
        { easing: EASE.outCubic },
      )
      m.to(none.value, { opacity: 0 }, DURATION.exit, { easing: EASE.in })
      m.to(accent.value, { opacity: 0 }, DURATION.standard, { easing: EASE.out, delay: 40 })
      m.to(soft.value, { opacity: 1 }, DURATION.standard, { easing: EASE.out })
      settleIn(m, requested.value, 140)
      await pause(700, props.k)
      if (!live()) return
      // Delivered: into her face, which answers.
      m.to(letter.value, { opacity: 0, transform: 'scale(0.35)' }, 220, { easing: EASE.out })
      pop(m, props.stage.avatar(), 0.05, 40)
      return
    }

    if (kind === 'fail') {
      // Refused in mid-flight: the letter turns round, lands in the button and
      // unfolds into the heart again, while the button fills back up.
      const home = heartPoint()
      fly(home, DURATION.gentle + 100)
      m.to(tilt.value, { transform: `rotate(0deg) scale(${SMALL})` }, DURATION.gentle + 100, { easing: EASE.outCubic })
      m.to(letter.value, { opacity: 1, transform: 'scale(1)' }, DURATION.quick)
      m.to(requested.value, { opacity: 0 }, DURATION.exit, { easing: EASE.in })
      m.to(soft.value, { opacity: 0 }, DURATION.standard, { easing: EASE.out, delay: 120 })
      m.to(accent.value, { opacity: 1 }, DURATION.standard, { easing: EASE.out, delay: 120 })
      m.to(none.value, { opacity: 1 }, DURATION.standard, { easing: EASE.out, delay: 200 })
      await pause(DURATION.gentle + 80, props.k)
      if (!live()) return
      m.to(letter.value, { opacity: 0, transform: 'scale(0.5)' }, 180, { easing: EASE.out })
      m.to(heart.value, OPEN, 240, { easing: EASE.outCubic, delay: 60 })
      return
    }

    if (kind === 'withdraw') {
      // Fetched back, quietly: the letter comes down from her, slower than it
      // went, and folds into the heart.
      const face = facePoint()
      place(face)
      m.set(heart.value, FOLDED)
      m.set(tilt.value, { transform: 'rotate(4deg) scale(0.8)' })
      crossfade(m, { ...layers(), none: null }, 'none')
      m.to(none.value, { opacity: 1 }, DURATION.standard, { easing: EASE.out, delay: 60 })
      m.animate(letter.value, [{ opacity: 0, transform: 'scale(0.6)' }, { opacity: 1, transform: 'scale(1)' }], 260)
      await pause(120, props.k)
      if (!live()) return
      const home = heartPoint()
      fly(home, 820)
      m.to(tilt.value, { transform: `rotate(0deg) scale(${SMALL})` }, 820, { easing: EASE.outCubic })
      await pause(780, props.k)
      if (!live()) return
      m.to(letter.value, { opacity: 0, transform: 'scale(0.5)' }, 180, { easing: EASE.out })
      m.to(heart.value, OPEN, 240, { easing: EASE.outCubic, delay: 60 })
      return
    }

    if (kind === 'accept') {
      // Her answer: a letter comes down from her face into the button.
      const g = props.stage.geo()
      const centre = { x: g.button.x + g.button.width / 2, y: g.button.y + g.button.height / 2 }
      place(facePoint())
      m.set(tilt.value, { transform: 'rotate(6deg) scale(0.8)' })
      pop(m, props.stage.avatar(), 0.05)
      m.animate(letter.value, [{ opacity: 0, transform: 'scale(0.6)' }, { opacity: 1, transform: 'scale(1)' }], 240, {
        delay: 80,
      })
      await pause(180, props.k)
      if (!live()) return
      fly(centre, 700)
      m.to(tilt.value, { transform: 'rotate(0deg) scale(1.1)' }, 700, { easing: EASE.outCubic })
      m.to(requested.value, { opacity: 0 }, DURATION.exit, { easing: EASE.in, delay: 220 })
      await pause(640, props.k)
      if (!live()) return
      // Arrived: the letter settles into the button and gives way to the fill.
      m.to(tilt.value, { transform: 'rotate(0deg) scale(1)' }, DURATION.standard, { easing: EASE.outCubic })
      m.to(letter.value, { opacity: 0, transform: 'scale(0.9)' }, DURATION.standard, { easing: EASE.out, delay: 140 })
      m.to(accent.value, { opacity: 1 }, DURATION.standard, { easing: EASE.out, delay: 80 })
      m.to(soft.value, { opacity: 0 }, DURATION.standard, { easing: EASE.out, delay: 180 })
      settleIn(m, connected.value, 300)
    }
  },
)
</script>

<template>
  <span ref="pill" class="pc-pill">
    <span ref="soft" class="pc-fill pc-off bg-surface-high" />
    <span ref="accent" class="pc-fill bg-accent" />
    <span class="pc-ink" :data-on="pressed" />
    <span ref="none" class="pc-label text-on-accent">
      <span ref="heart" class="flex">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M12 20.2s-7.6-4.4-7.6-10.1A4.3 4.3 0 0 1 12 7.5a4.3 4.3 0 0 1 7.6 2.6c0 5.7-7.6 10.1-7.6 10.1Z" />
        </svg>
      </span>
      Verbinden
    </span>
    <span ref="requested" class="pc-label pc-off text-ink-faint">Angefragt</span>
    <span ref="connected" class="pc-label pc-off text-on-accent">Nachricht</span>
  </span>

  <Teleport defer :to="stage.sky">
    <span ref="flyX" class="pc-fly">
      <span ref="flyY" class="pc-fly">
        <span ref="letter" class="pc-fly o1-letter pc-off">
          <svg ref="tilt" class="o1-tilt" width="28" height="21" viewBox="0 0 24 18" fill="none" aria-hidden="true">
            <rect x="0.75" y="0.75" width="22.5" height="16.5" rx="2.5" class="fill-surface-lowest stroke-accent" stroke-width="1.5" />
            <path
              class="fill-surface-lowest stroke-accent"
              d="M1.75 2.25 12 9.75l10.25-7.5Z"
              stroke-width="1.5"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </span>
      </span>
    </span>
  </Teleport>
</template>

<style scoped>
/* Centred on its flight point. */
.o1-letter {
  left: -14px;
  top: -10.5px;
}
.o1-tilt {
  display: block;
  overflow: visible;
}
</style>
