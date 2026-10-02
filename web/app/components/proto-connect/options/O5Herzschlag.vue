<script setup lang="ts">
import { DURATION, EASE, crossfade, pause, pop, settleIn, useMotion, type OptionProps } from '../-proto'

// 5 · Herzschlag. The quietest one. The heart in the button beats once under
// the finger, and the beat arrives at her: a soft ring of the pale periwinkle
// ripples out of her face across the head of the sheet, behind her, and her
// face answers with the Pop. The button cross-fades to the quiet "Angefragt".
// Her yes is her heartbeat — two rings, lub-dub — and the button fills to
// "Nachricht". Taking it back is one faint ring drawing in, without a beat.
const props = defineProps<OptionProps>()
const m = useMotion(() => props.k)

const accent = useTemplateRef<HTMLElement>('accent')
const soft = useTemplateRef<HTMLElement>('soft')
const none = useTemplateRef<HTMLElement>('none')
const heart = useTemplateRef<HTMLElement>('heart')
const requested = useTemplateRef<HTMLElement>('requested')
const connected = useTemplateRef<HTMLElement>('connected')
const ring1 = useTemplateRef<HTMLElement>('ring1')
const ring2 = useTemplateRef<HTMLElement>('ring2')

const layers = () => ({
  accent: accent.value,
  soft: soft.value,
  none: none.value,
  requested: requested.value,
  connected: connected.value,
})

/** One ring out of her face: from her edge, growing, fading as it goes. */
function ripple(el: HTMLElement | null, reach: number, strength: number, ms: number, delay = 0) {
  m.animate(
    el,
    [
      { opacity: strength, transform: 'scale(1)' },
      { opacity: 0, transform: `scale(${reach})` },
    ],
    ms,
    { easing: EASE.outCubic, delay },
  )
}

/** The beat of the heart icon: up quickly, back over a little longer. */
function beat(delay = 0, amount = 0.28) {
  m.animate(
    heart.value,
    [
      { transform: 'scale(1)', easing: EASE.out },
      { transform: `scale(${1 + amount})`, offset: 0.3, easing: EASE.outCubic },
      { transform: 'scale(1)' },
    ],
    360,
    { easing: 'linear', delay },
  )
}

let step = 0

watch(
  () => props.cue.n,
  async () => {
    const { kind } = props.cue
    if (kind === 'sent' || kind === 'ask' || kind === 'keep') return
    const id = ++step
    const live = () => id === step
    if (kind === 'reset') return m.clear()

    if (props.calm) {
      crossfade(m, layers(), props.state)
      // The ring without the growing: it glows behind her once and goes.
      if (kind === 'request' || kind === 'accept') {
        m.set(ring1.value, { transform: 'scale(1.5)' })
        m.animate(ring1.value, [{ opacity: 0 }, { opacity: 0.8, offset: 0.35 }, { opacity: 0 }], DURATION.gentle * 2, {
          easing: EASE.out,
        })
      }
      return
    }

    if (kind === 'request') {
      // The beat under the finger…
      beat()
      // …arrives at her: a ring out of her face, and her face answers.
      ripple(ring1.value, 3.4, 0.9, 1250, 150)
      pop(m, props.stage.avatar(), 0.05, 150)
      // The button cross-fades to the quiet state.
      crossfade(m, { ...layers(), requested: null }, 'requested', 220)
      settleIn(m, requested.value, 300, 4)
      return
    }

    if (kind === 'fail') {
      // The beat dies away early; the button is simply back.
      m.to(ring1.value, { opacity: 0 }, DURATION.quick, { easing: EASE.out })
      m.to(heart.value, { transform: 'scale(1)' }, DURATION.quick, { easing: EASE.out })
      crossfade(m, layers(), 'none', 60)
      return
    }

    if (kind === 'withdraw') {
      // Taken back: one faint ring draws in towards her, no beat.
      m.animate(
        ring1.value,
        [
          { opacity: 0, transform: 'scale(2.2)' },
          { opacity: 0.6, transform: 'scale(1.5)', offset: 0.45 },
          { opacity: 0, transform: 'scale(1)' },
        ],
        DURATION.gentle * 2,
        { easing: EASE.outCubic },
      )
      crossfade(m, layers(), 'none', 120)
      return
    }

    if (kind === 'accept') {
      // Her heartbeat: lub — dub.
      pop(m, props.stage.avatar(), 0.05)
      ripple(ring1.value, 3.8, 0.95, 1300)
      await pause(240, props.k)
      if (!live()) return
      pop(m, props.stage.avatar(), 0.04)
      ripple(ring2.value, 3, 0.7, 1150)
      // …and the button fills.
      crossfade(m, { ...layers(), connected: null }, 'connected', 80)
      settleIn(m, connected.value, 160, 4)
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

  <Teleport defer :to="stage.halo">
    <span ref="ring1" class="o5-ring pc-off" />
    <span ref="ring2" class="o5-ring pc-off" />
  </Teleport>
</template>

<style scoped>
/* A disc the size of her face, behind it: as it grows and fades it reads as
   a soft ring leaving her edge. */
.o5-ring {
  position: absolute;
  left: calc(var(--size-avatar-xl) / -2);
  top: calc(var(--size-avatar-xl) / -2);
  width: var(--size-avatar-xl);
  height: var(--size-avatar-xl);
  border-radius: var(--radius-pill);
  background: var(--color-accent-soft);
  will-change: transform, opacity;
}
</style>
