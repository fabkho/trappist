<script setup lang="ts">
import { DURATION, EASE, SPRING, crossfade, pause, settleIn, useMotion, within, type OptionProps } from '../-proto'

// 3 · Zwei Kreise. People first: the request is two faces in the button. On
// the tap the heart goes, a ghost of you (a ring, nobody yet) comes in from the
// left end of the pill and her face from the right, and they drift towards each
// other until they flank "Angefragt" — close, not touching. Her yes closes the
// gap: they meet in the middle and overlap like two rings (the one spring on
// the screen), your ghost fills in, the pill fills underneath, and the pair
// steps aside for "Nachricht". Taking it back lets them drift apart again.
const props = defineProps<OptionProps>()
const m = useMotion(() => props.k)

const pill = useTemplateRef<HTMLElement>('pill')
const accent = useTemplateRef<HTMLElement>('accent')
const soft = useTemplateRef<HTMLElement>('soft')
const none = useTemplateRef<HTMLElement>('none')
const requested = useTemplateRef<HTMLElement>('requested')
const requestedText = useTemplateRef<HTMLElement>('requestedText')
const connected = useTemplateRef<HTMLElement>('connected')
const pairSlot = useTemplateRef<HTMLElement>('pairSlot')
const connectedText = useTemplateRef<HTMLElement>('connectedText')

const youX = useTemplateRef<HTMLElement>('youX')
const youFace = useTemplateRef<HTMLElement>('youFace')
const youGhost = useTemplateRef<HTMLElement>('youGhost')
const youSolid = useTemplateRef<HTMLElement>('youSolid')
const herX = useTemplateRef<HTMLElement>('herX')
const herFace = useTemplateRef<HTMLElement>('herFace')

const layers = () => ({
  accent: accent.value,
  soft: soft.value,
  none: none.value,
  requested: requested.value,
  connected: connected.value,
})

/** Face size (avatar `sm`) and how far two faces overlap when they meet. */
const FACE = 32
const OVERLAP = 12

/** The x of each face's left edge for every moment, in the pill's pixels. */
function spots() {
  // The pill's own pixels: the zoom of Vergleich and the press both measured out.
  const el = pill.value
  const s = el && el.offsetWidth ? el.getBoundingClientRect().width / el.offsetWidth : 1
  const width = el?.offsetWidth ?? 0
  const text = within(requestedText.value, pill.value, s)
  const slot = within(pairSlot.value, pill.value, s)
  const inset = (50 - FACE) / 2
  const mid = width / 2
  return {
    edge: { you: inset, her: width - inset - FACE },
    apart: { you: text.x - 14 - FACE, her: text.x + text.width + 14 },
    meet: { you: mid - FACE + OVERLAP / 2, her: mid - OVERLAP / 2 },
    beside: { you: slot.x, her: slot.x + FACE - OVERLAP },
  }
}

function at(el: HTMLElement | null, x: number) {
  m.set(el, { transform: `translateX(${x}px)` })
}
function move(el: HTMLElement | null, x: number, ms: number, easing: string, delay = 0) {
  m.to(el, { transform: `translateX(${x}px)` }, ms, { easing, delay })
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
    const p = spots()

    if (props.calm) {
      crossfade(m, layers(), props.state)
      // The faces, simply there or not, never moving.
      const faces = [youFace.value, herFace.value]
      if (kind === 'request') {
        at(youX.value, p.apart.you)
        at(herX.value, p.apart.her)
        for (const face of faces) m.to(face, { opacity: 1, transform: 'scale(1)' }, DURATION.standard, { easing: EASE.out })
      } else if (kind === 'accept') {
        for (const face of faces) m.to(face, { opacity: 0, transform: 'scale(1)' }, DURATION.exit, { easing: EASE.in })
        await pause(DURATION.exit, props.k)
        if (!live()) return
        at(youX.value, p.beside.you)
        at(herX.value, p.beside.her)
        m.set(youGhost.value, { opacity: 0 })
        m.set(youSolid.value, { opacity: 1 })
        m.set(connectedText.value, { opacity: 1 })
        for (const face of faces) m.to(face, { opacity: 1 }, DURATION.standard, { easing: EASE.out })
      } else {
        for (const face of faces) m.to(face, { opacity: 0 }, DURATION.exit, { easing: EASE.in })
      }
      return
    }

    if (kind === 'request') {
      m.set(youGhost.value, { opacity: 1 })
      m.set(youSolid.value, { opacity: 0 })
      at(youX.value, p.edge.you)
      at(herX.value, p.edge.her)
      // The heart goes, the pill goes quiet…
      m.to(none.value, { opacity: 0 }, DURATION.exit, { easing: EASE.in })
      m.to(accent.value, { opacity: 0 }, DURATION.standard, { easing: EASE.out, delay: 60 })
      m.to(soft.value, { opacity: 1 }, DURATION.standard, { easing: EASE.out })
      // …you and she come in at the two ends…
      for (const face of [youFace.value, herFace.value]) {
        m.animate(face, [{ opacity: 0, transform: 'scale(0.6)' }, { opacity: 1, transform: 'scale(1)' }], DURATION.standard, {
          easing: EASE.outCubic,
          delay: 90,
        })
      }
      // …and drift towards each other, slowly, until "Angefragt" is between you.
      move(youX.value, p.apart.you, 1000, EASE.outQuint, 150)
      move(herX.value, p.apart.her, 1000, EASE.outQuint, 150)
      settleIn(m, requested.value, 380)
      return
    }

    if (kind === 'fail' || kind === 'withdraw') {
      // Apart again: back out to the ends, and gone; the heart returns.
      const ms = kind === 'fail' ? DURATION.gentle + 100 : DURATION.gentle + 250
      move(youX.value, p.edge.you, ms, EASE.outCubic)
      move(herX.value, p.edge.her, ms, EASE.outCubic)
      for (const face of [youFace.value, herFace.value]) {
        m.to(face, { opacity: 0, transform: 'scale(0.8)' }, ms * 0.8, { easing: EASE.out, delay: ms * 0.2 })
      }
      crossfade(m, layers(), 'none', kind === 'fail' ? 80 : 160)
      return
    }

    if (kind === 'accept') {
      // The gap closes: they meet and overlap, like two rings — on the avatar spring.
      m.to(requested.value, { opacity: 0 }, DURATION.exit, { easing: EASE.in })
      move(youX.value, p.meet.you, SPRING.duration, SPRING.easing, 80)
      move(herX.value, p.meet.her, SPRING.duration, SPRING.easing, 80)
      // Your ghost fills in; the pill fills underneath.
      m.to(youGhost.value, { opacity: 0 }, DURATION.standard, { easing: EASE.out, delay: 260 })
      m.to(youSolid.value, { opacity: 1 }, DURATION.standard, { easing: EASE.out, delay: 220 })
      m.to(accent.value, { opacity: 1 }, DURATION.standard, { easing: EASE.out, delay: 280 })
      m.to(soft.value, { opacity: 0 }, DURATION.standard, { easing: EASE.out, delay: 380 })
      await pause(720, props.k)
      if (!live()) return
      // Together, they step aside for "Nachricht".
      move(youX.value, p.beside.you, DURATION.gentle, EASE.outQuint)
      move(herX.value, p.beside.her, DURATION.gentle, EASE.outQuint)
      m.set(connected.value, { opacity: 1 })
      settleIn(m, connectedText.value, 80)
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
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M12 20.2s-7.6-4.4-7.6-10.1A4.3 4.3 0 0 1 12 7.5a4.3 4.3 0 0 1 7.6 2.6c0 5.7-7.6 10.1-7.6 10.1Z" />
      </svg>
      Verbinden
    </span>
    <span ref="requested" class="pc-label pc-off text-ink-faint"><span ref="requestedText">Angefragt</span></span>
    <span ref="connected" class="pc-label pc-off text-on-accent">
      <!-- Where the pair comes to rest: two faces overlapping. -->
      <span ref="pairSlot" class="o3-slot" aria-hidden="true" />
      <span ref="connectedText" class="pc-off">Nachricht</span>
    </span>

    <!-- The two faces, placed by their transform along the pill. -->
    <span ref="youX" class="o3-x">
      <span ref="youFace" class="o3-face pc-off">
        <span ref="youGhost" class="o3-ghost text-ink-faint" />
        <span ref="youSolid" class="o3-solid pc-off">
          <AppAvatar member-id="m-anna" name="Anna" size="sm" />
        </span>
      </span>
    </span>
    <span ref="herX" class="o3-x">
      <span ref="herFace" class="o3-face pc-off">
        <span class="o3-solid">
          <AppAvatar member-id="m-johanna" name="Johanna" size="sm" />
        </span>
      </span>
    </span>
  </span>
</template>

<style scoped>
.o3-slot {
  display: block;
  width: calc(2 * var(--size-avatar-sm) - 12px);
  height: var(--size-avatar-sm);
}
.o3-x {
  position: absolute;
  left: 0;
  top: calc((var(--size-button) - var(--size-avatar-sm)) / 2);
  z-index: 5;
  display: block;
  pointer-events: none;
  will-change: transform;
}
.o3-face {
  position: relative;
  display: block;
  width: var(--size-avatar-sm);
  height: var(--size-avatar-sm);
}
/* You, before she has said yes: a ring, nobody in it yet. */
.o3-ghost {
  position: absolute;
  inset: 0;
  border-radius: var(--radius-pill);
  box-shadow: inset 0 0 0 var(--stroke-focus) currentColor;
}
.o3-solid {
  position: absolute;
  inset: 0;
  display: flex;
  border-radius: var(--radius-pill);
}
/* Over each other, each face keeps a thin edge of the ground it sits on. */
.o3-x:last-child .o3-solid {
  box-shadow: 0 0 0 var(--stroke-focus) var(--color-surface-lowest);
}
</style>
