<script setup lang="ts">
import { member } from '~/copy/member'
import { translateChatError } from '~/data/chat'
import { useChatStore } from '~/stores/chat'
import { useMemberStore } from '~/stores/member'
import {
  ANSWER,
  ANSWER_DELAY,
  ANSWER_MS,
  BURST,
  BURST_DELAY,
  BURST_MS,
  DRAIN_MS,
  DURATION,
  EASE,
  ROLL,
  SPARK_STAGGER,
  createMotion,
  discAt,
  sparkFrames,
  type Spark,
} from './funkeln'

// The pinned action area of the sheet (docs/DESIGN.md §6/§7): unboxed, never a
// card in the content. The four states of the connect request, plus the
// question before a request is taken back, are laid over each other in one
// grid cell, so the area is as tall as the tallest of them and nothing moves
// (docs/MOTION.md, "Crossfade").
//
// "Verbinden", "Angefragt" and "Nachricht" are one pill that changes with
// "Funkeln" (docs/MOTION.md, `funkeln.ts`): the accent runs into the finger and
// leaves it as a few rising ✦ while the label rolls to "Angefragt"; a yes fills
// the pill again and three small ✦ rise off it; taking a request back fills it
// quietly; a refusal turns all of it back from wherever it had got to. The
// store is optimistic and flips the state the moment she taps, so the motion
// starts on the tap and the request travels alongside it; this renders the
// state and forwards taps. A refusal's sentence shows over the area, not in it.
//
// The sheet places the area: it is the footer fixed at the bottom of the
// screen (MemberSheet.vue), positioned absolutely, which is what the sentence
// and the sparks are placed against.
const store = useMemberStore()

type Layer = 'loading' | 'none' | 'requested' | 'withdraw' | 'incoming' | 'connected'

const layer = computed<Layer>(() => {
  if (!store.connectionReady) return 'loading'
  if (store.confirmingWithdraw) return 'withdraw'
  return store.connection.state
})

/** The pill's resting look: under the question it still reads "Angefragt". */
type Look = 'none' | 'requested' | 'connected'
const look = computed<Look>(() => {
  if (layer.value === 'requested' || layer.value === 'withdraw') return 'requested'
  if (layer.value === 'connected') return 'connected'
  return 'none'
})
const pillShown = computed(() => layer.value === 'none' || layer.value === 'requested' || layer.value === 'connected')
const pillLabel = computed(() =>
  look.value === 'none' ? member.connect.none : look.value === 'requested' ? member.connect.requested : member.connect.message,
)
const pillTestId = computed(() =>
  look.value === 'none' ? 'member.connect' : look.value === 'requested' ? 'member.requestedButton' : 'member.message',
)

// "Nachricht" opens the conversation with her (`/inbox/<id>`, the chat); the
// sheet closes because the new route has no `?mitglied`. Should the
// conversation not be found (offline, or no longer connected), the sentence
// shows in the hint line under the pill; it goes again with the next member.
const chatStore = useChatStore()
const chatError = ref<string | null>(null)
let openingChat = false

async function openChat() {
  const memberId = store.id
  if (!memberId || openingChat) return
  openingChat = true
  chatError.value = null
  const result = await chatStore.conversationWith(memberId).finally(() => (openingChat = false))
  if (store.id !== memberId) return
  if (result.error !== null || !result.data) {
    chatError.value = result.error ?? translateChatError('message_conversation_unavailable')
    return
  }
  await navigateTo(`/inbox/${result.data}`)
}

// ------------------------------------------------------------------- press

const root = ref<HTMLElement | null>(null)
const pill = ref<HTMLElement | null>(null)
const disc = ref<HTMLElement | null>(null)
const labelNone = ref<HTMLElement | null>(null)
const labelRequested = ref<HTMLElement | null>(null)
const labelConnected = ref<HTMLElement | null>(null)

/** Where the finger came down, in the area's own pixels; `null` for a keyboard. */
let tap: { x: number; y: number } | null = null
function touch(event: PointerEvent) {
  const box = root.value?.getBoundingClientRect()
  tap = box ? { x: event.clientX - box.left, y: event.clientY - box.top } : null
}

// "Andrücken" (AppButton): the pill sinks under the finger over `quick` and
// settles back over `standard`; a short tap is held for `quick`.
const pressed = ref(false)
let pressedAt = 0
let lift: ReturnType<typeof setTimeout> | undefined
function down(event: PointerEvent) {
  if (event.button > 0) return
  touch(event)
  clearTimeout(lift)
  pressed.value = true
  pressedAt = performance.now()
}
function up() {
  if (!pressed.value) return
  const rest = DURATION.quick - (performance.now() - pressedAt)
  clearTimeout(lift)
  if (rest > 0) lift = setTimeout(() => (pressed.value = false), rest)
  else pressed.value = false
}

// ------------------------------------------------------------------- taps

/**
 * What the last tap meant, for the state change it causes. The store flips the
 * state at once, and the watcher below runs in the flush that change queued,
 * before this microtask; a tap that changed nothing is forgotten after it.
 * Set after the store call, so it is queued behind that flush.
 */
let intent: 'request' | 'accept' | null = null
function mean(kind: 'request' | 'accept') {
  intent = kind
  queueMicrotask(() => (intent = null))
}

function main(event: MouseEvent) {
  // A keyboard "click" has no pointer: the motion starts from the middle.
  if (event.detail === 0) tap = null
  if (layer.value === 'none') {
    store.connect()
    mean('request')
  } else if (layer.value === 'requested') void store.askWithdraw()
  else if (layer.value === 'connected') void openChat()
}

function accept(event: MouseEvent) {
  if (event.detail === 0) tap = null
  store.respond(true)
  mean('accept')
}

// ------------------------------------------------------------------- motion

const motion = createMotion()
let run = 0

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** The pill's middle and the tap, in the area's pixels; the tap falls back to the middle. */
function geometry() {
  const area = root.value?.getBoundingClientRect()
  const box = pill.value?.getBoundingClientRect()
  if (!area || !box) return null
  const centre = { x: box.left - area.left + box.width / 2, y: box.top - area.top + box.height / 2 }
  const at = tap ?? centre
  return { centre, tap: at, offset: { dx: at.x - centre.x, dy: at.y - centre.y } }
}

const rollOut = (el: HTMLElement | null, dir: 1 | -1, delay = 0) =>
  motion.to(el, { opacity: 0, transform: `translateY(${-dir * ROLL}px)` }, DURATION.standard, { easing: EASE.outCubic, delay })
const rollIn = (el: HTMLElement | null, dir: 1 | -1, delay = 0) =>
  motion.animate(
    el,
    [
      { opacity: 0, transform: `translateY(${dir * ROLL}px)` },
      { opacity: 1, transform: 'translateY(0)' },
    ],
    DURATION.gentle,
    { easing: EASE.outQuint, delay },
  )

/** The calm fallback of every change: the accent and the labels crossfade, nothing moves. */
function crossfade(to: Look) {
  motion.set(disc.value, discAt(0, 0, 1))
  motion.to(disc.value, { opacity: to === 'requested' ? 0 : 1 }, DURATION.standard, { easing: EASE.out })
  const labels: [HTMLElement | null, Look][] = [
    [labelNone.value, 'none'],
    [labelRequested.value, 'requested'],
    [labelConnected.value, 'connected'],
  ]
  for (const [el, own] of labels) {
    if (!el) continue
    const entering = own === to
    motion.to(el, { opacity: entering ? 1 : 0, transform: 'translateY(0)' }, entering ? DURATION.standard : DURATION.exit, {
      easing: entering ? EASE.out : EASE.in,
      delay: entering ? 60 : 0,
    })
  }
}

/** Once everything of this run has played out, the resting CSS (the same look) takes over. */
async function settle(id: number) {
  await motion.settled()
  if (id === run) motion.clear()
}

// The sparks: rendered only while they fly, so none are left in the page.
type Flying = { id: number; spark: Spark; x: number; y: number; delay: number; ms: number }
const sparks = ref<Flying[]>([])
let sparkId = 0
const sky = ref<HTMLElement | null>(null)

async function burst(set: Spark[], x: number, y: number, delay: number, ms: number) {
  const flying = set.map((spark, i) => ({ id: ++sparkId, spark, x, y, delay: delay + i * SPARK_STAGGER, ms }))
  sparks.value = [...sparks.value, ...flying]
  await nextTick()
  for (const f of flying) {
    const outer = sky.value?.querySelector<HTMLElement>(`[data-spark="${f.id}"]`)
    const inner = outer?.firstElementChild
    if (!outer || !inner) continue
    const { flight, glint } = sparkFrames(f.spark, f.x, f.y)
    outer.animate(flight, { duration: f.ms, delay: f.delay, easing: EASE.outQuint, fill: 'both' })
    inner.animate(glint, { duration: f.ms, delay: f.delay, easing: EASE.outCubic, fill: 'both' })
  }
  const last = Math.max(...flying.map((f) => f.delay + f.ms))
  const ids = new Set(flying.map((f) => f.id))
  setTimeout(() => (sparks.value = sparks.value.filter((f) => !ids.has(f.id))), last + 50)
}

/** A refusal: the sparks in the air go out at once, then leave the page. */
function douse() {
  const inners = sky.value?.querySelectorAll<HTMLElement>('[data-spark] > *') ?? []
  for (const el of inners) {
    const opacity = getComputedStyle(el).opacity
    const transform = getComputedStyle(el).transform
    for (const animation of el.getAnimations()) animation.cancel()
    el.animate([{ opacity, transform }, { opacity: 0, transform }], { duration: DURATION.quick, easing: EASE.out, fill: 'both' })
  }
  setTimeout(() => (sparks.value = []), DURATION.quick + 50)
}

function play(from: Layer, to: Layer, why: typeof intent) {
  const id = ++run
  const g = geometry()
  if (!g) {
    motion.clear()
    return
  }

  // Reduce Motion: a crossfade, no sparks, no roll.
  if (calm()) {
    if (to === 'none' || to === 'requested' || to === 'connected') {
      crossfade(to)
      void settle(id)
    } else motion.clear()
    return
  }

  // Verbinden → Angefragt, on her tap.
  if (from === 'none' && to === 'requested' && why === 'request') {
    lastTap = g.offset
    // The ink runs together under the finger…
    motion.set(disc.value, { ...discAt(g.offset.dx, g.offset.dy, 1), opacity: 1 })
    motion.to(disc.value, discAt(g.offset.dx, g.offset.dy, 0), DRAIN_MS, { easing: EASE.outCubic })
    // …"Verbinden" rolls up and away, "Angefragt" rolls in from below…
    rollOut(labelNone.value, 1)
    rollIn(labelRequested.value, 1, 200)
    // …and the ink leaves it as a few ✦, rising, slowing, going out.
    void burst(BURST, g.tap.x, g.tap.y, BURST_DELAY, BURST_MS)
    void settle(id)
    return
  }

  // Refused: the sparks go out at once, the ink comes back from where it went.
  if (from === 'requested' && to === 'none') {
    douse()
    motion.to(disc.value, { ...discAt(lastTap.dx, lastTap.dy, 1), opacity: 1 }, DURATION.gentle + 100, { easing: EASE.outCubic })
    rollOut(labelRequested.value, -1)
    rollIn(labelNone.value, -1, 120)
    void settle(id)
    return
  }

  // Taken back: the quiet way, it fills from the middle and rolls down, no spark.
  if (from === 'withdraw' && to === 'none') {
    motion.set(disc.value, { ...discAt(0, 0, 0), opacity: 1 })
    motion.to(disc.value, discAt(0, 0, 1), DURATION.gentle + 150, { easing: EASE.outCubic, delay: 80 })
    motion.set(labelRequested.value, { opacity: 1, transform: 'translateY(0)' })
    rollOut(labelRequested.value, -1)
    rollIn(labelNone.value, -1, 160)
    void settle(id)
    return
  }

  // A yes: hers arriving (from "Angefragt"), or hers accepted with "Annehmen".
  if (to === 'connected' && from !== 'connected') {
    const mine = from === 'incoming' && why === 'accept'
    const origin = mine ? g.offset : { dx: 0, dy: 0 }
    motion.set(disc.value, { ...discAt(origin.dx, origin.dy, 0), opacity: 1 })
    motion.to(disc.value, discAt(origin.dx, origin.dy, 1), DURATION.gentle + 250, { easing: EASE.outCubic })
    if (from === 'incoming') {
      // The pill comes in under "Annehmen": nothing of it to roll away.
      motion.set(labelNone.value, { opacity: 0 })
      motion.set(labelRequested.value, { opacity: 0 })
    } else rollOut(labelRequested.value, 1)
    rollIn(labelConnected.value, 1, 180)
    const at = mine ? g.tap : { x: g.centre.x, y: g.centre.y - 10 }
    void burst(ANSWER, at.x, at.y, ANSWER_DELAY, ANSWER_MS)
    void settle(id)
    return
  }

  // Anything else (a state read again, a refused answer, a withdrawal refused):
  // the pill crossfades to where it is now, or rests if it is not shown.
  if (to === 'none' || to === 'requested' || to === 'connected') {
    crossfade(to)
    void settle(id)
  } else motion.clear()
}

/** Where the last request's ink went, so a refusal brings it back from there. */
let lastTap = { dx: 0, dy: 0 }

// Before the DOM follows the state, so every animation starts from what is on screen.
watch(layer, (to, from) => {
  // The question and back ("Behalten") leave the pill as it is.
  if ((from === 'requested' && to === 'withdraw') || (from === 'withdraw' && to === 'requested')) return
  if (from === 'loading' || to === 'loading') {
    run++
    motion.clear()
    return
  }
  const why = intent
  intent = null
  play(from, to, why)
})

watch(
  () => store.id,
  () => {
    chatError.value = null
    run++
    motion.clear()
    sparks.value = []
  },
)

onBeforeUnmount(() => {
  clearTimeout(lift)
  motion.clear()
})
</script>

<template>
  <div
    ref="root"
    class="member-connect border-t-(length:--stroke-hairline) border-outline/50 bg-surface px-screen pt-md"
    role="group"
    :aria-label="member.connect.area"
    data-testid="member.actions"
    :data-state="layer"
  >
    <!-- A refusal, over the area: the state has already gone back. -->
    <Transition name="member-note">
      <div
        v-if="store.actionError"
        class="absolute inset-x-0 bottom-full z-20 px-screen pb-sm"
        data-testid="member.error"
        @click="store.dismissError()"
      >
        <ErrorBanner>{{ store.actionError }}</ErrorBanner>
      </div>
    </Transition>

    <div class="grid">
      <!-- Not read yet: a quiet pill of the same height. -->
      <div class="member-layer" :data-active="layer === 'loading' || undefined" :inert="layer !== 'loading'" aria-hidden="true">
        <div class="h-(--size-button) rounded-pill bg-surface-container" data-testid="member.connectLoading" />
      </div>

      <!-- none · requested · connected: one pill, and the line under it -->
      <div class="member-layer" :data-active="pillShown || undefined" :inert="!pillShown">
        <div
          ref="pill"
          class="funkeln-pill relative isolate h-(--size-button) overflow-hidden rounded-pill text-label font-medium whitespace-nowrap select-none"
          :data-look="look"
          :data-pressed="pressed || undefined"
        >
          <span class="absolute inset-0 bg-surface-high" aria-hidden="true" />
          <span ref="disc" class="funkeln-disc bg-accent" aria-hidden="true" />
          <span ref="labelNone" class="funkeln-label funkeln-label-none text-on-accent" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 20.2s-7.6-4.4-7.6-10.1A4.3 4.3 0 0 1 12 7.5a4.3 4.3 0 0 1 7.6 2.6c0 5.7-7.6 10.1-7.6 10.1Z" />
            </svg>
            {{ member.connect.none }}
          </span>
          <span ref="labelRequested" class="funkeln-label funkeln-label-requested text-ink-faint" aria-hidden="true">
            {{ member.connect.requested }}
          </span>
          <span ref="labelConnected" class="funkeln-label funkeln-label-connected text-on-accent" aria-hidden="true">
            {{ member.connect.message }}
          </span>
          <span class="funkeln-ink" aria-hidden="true" />
          <button
            type="button"
            class="absolute inset-0 z-10 rounded-pill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            :aria-describedby="look === 'requested' ? 'member-requested-hint' : look === 'connected' && chatError ? 'member-chat-error' : undefined"
            :data-testid="pillTestId"
            @pointerdown="down"
            @pointerup="up"
            @pointercancel="up"
            @pointerleave="up"
            @click="main"
          >
            <span class="sr-only">{{ pillLabel }}</span>
          </button>
        </div>
        <div class="mt-sm grid text-center text-caption text-ink-faint">
          <p
            id="member-requested-hint"
            class="funkeln-hint"
            :data-active="layer === 'requested' || undefined"
            data-testid="member.requestedHint"
          >
            {{ member.connect.requestedHint }}
          </p>
          <p
            id="member-chat-error"
            class="funkeln-hint text-error"
            :data-active="(layer === 'connected' && chatError) || undefined"
            aria-live="polite"
            data-testid="member.chatError"
          >
            {{ chatError ?? '' }}
          </p>
        </div>
      </div>

      <!-- the question before taking it back -->
      <div class="member-layer" :data-active="layer === 'withdraw' || undefined" :inert="layer !== 'withdraw'" role="group" :aria-label="member.connect.withdrawAsk">
        <div class="flex items-center gap-sm">
          <AppButton tone="secondary" :block="false" class="flex-1" data-testid="member.withdrawKeep" @click="store.keepRequest()">
            {{ member.connect.withdrawKeep }}
          </AppButton>
          <AppButton tone="destructive" :block="false" class="flex-1" data-testid="member.withdrawConfirm" @click="store.withdraw()">
            {{ member.connect.withdraw }}
          </AppButton>
        </div>
        <p class="mt-sm text-center text-caption text-ink-faint" data-testid="member.withdrawAsk">
          {{ member.connect.withdrawAsk }}
        </p>
      </div>

      <!-- incoming -->
      <div class="member-layer" :data-active="layer === 'incoming' || undefined" :inert="layer !== 'incoming'" @pointerdown.capture="touch">
        <div class="flex items-center gap-sm">
          <AppButton :block="false" class="flex-2" data-testid="member.accept" @click="accept">
            {{ member.connect.accept }}
          </AppButton>
          <AppButton tone="tertiary" :block="false" class="flex-1" data-testid="member.decline" @click="store.respond(false)">
            {{ member.connect.decline }}
          </AppButton>
        </div>
      </div>
    </div>

    <!-- Where the ✦ fly: over the area and up over the head, never taking a tap. -->
    <div ref="sky" class="funkeln-sky" aria-hidden="true">
      <span v-for="f in sparks" :key="f.id" class="funkeln-fly" :data-spark="f.id" data-testid="member.spark">
        <span
          class="funkeln-spark"
          :class="f.spark.soft ? 'text-accent-soft' : 'text-accent'"
          :style="{ '--spark': `${f.spark.size}px` }"
        >
          <SparkleMark :size="f.spark.size" />
        </span>
      </span>
    </div>
  </div>
</template>

<style scoped>
/* All layers share the one grid cell; the tallest sets the height. The
   incoming one fades in over `standard`, the outgoing one out over `exit`
   (docs/MOTION.md). `visibility` goes last, so a faded layer can no longer be
   focused or tapped. Reduce Motion keeps this: crossfades stay. */
.member-connect {
  padding-bottom: calc(env(safe-area-inset-bottom) + var(--spacing-md));
}
.member-layer {
  grid-area: 1 / 1;
  opacity: 0;
  visibility: hidden;
  transition:
    opacity var(--duration-exit) ease-in,
    visibility 0s linear var(--duration-exit);
}
.member-layer[data-active] {
  opacity: 1;
  visibility: visible;
  transition:
    opacity var(--duration-standard) ease-out,
    visibility 0s;
}

/* "Andrücken" on the pill: sinks over `quick`, settles back over `standard`. */
.funkeln-pill {
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
  transition: transform var(--duration-standard) cubic-bezier(0.22, 1, 0.36, 1);
}
.funkeln-pill[data-pressed] {
  transform: translateY(1px) scale(0.97);
  transition-duration: var(--duration-quick);
  transition-timing-function: cubic-bezier(0, 0, 0.58, 1);
}
.funkeln-ink {
  position: absolute;
  inset: 0;
  z-index: 5;
  border-radius: inherit;
  background: var(--color-ink);
  opacity: 0;
  pointer-events: none;
  transition: opacity var(--duration-quick) ease-out;
}
.funkeln-pill[data-pressed] .funkeln-ink {
  opacity: 0.08;
}

/* The accent as a disc larger than any pill's diagonal: at scale 1 it covers the
   pill from wherever it is centred, at (almost) 0 it has run into one point. */
.funkeln-disc {
  --r: calc(var(--size-max-content) + var(--size-button));
  position: absolute;
  left: 50%;
  top: 50%;
  width: calc(2 * var(--r));
  height: calc(2 * var(--r));
  margin: calc(-1 * var(--r)) 0 0 calc(-1 * var(--r));
  border-radius: 50%;
  transform: translate(0, 0) scale(1);
  will-change: transform;
  pointer-events: none;
}
.funkeln-pill[data-look='requested'] .funkeln-disc {
  transform: translate(0, 0) scale(0.001);
}

/* A label: fills the pill and centres what it holds. At rest only the look's own shows. */
.funkeln-label {
  position: absolute;
  inset: 0;
  z-index: 4;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--spacing-sm);
  opacity: 0;
  pointer-events: none;
}
.funkeln-pill[data-look='none'] .funkeln-label-none,
.funkeln-pill[data-look='requested'] .funkeln-label-requested,
.funkeln-pill[data-look='connected'] .funkeln-label-connected {
  opacity: 1;
}

/* The line under the pill: the hint or the note, crossfaded in one cell. */
.funkeln-hint {
  grid-area: 1 / 1;
  min-height: var(--text-caption--line-height);
  opacity: 0;
  visibility: hidden;
  transition:
    opacity var(--duration-exit) ease-in,
    visibility 0s linear var(--duration-exit);
}
.funkeln-hint[data-active] {
  opacity: 1;
  visibility: visible;
  transition:
    opacity var(--duration-standard) ease-out var(--duration-quick),
    visibility 0s;
}

/* Where the sparks travel: the area's box, nothing clipped, above the layers. */
.funkeln-sky {
  position: absolute;
  inset: 0;
  z-index: 10;
  overflow: visible;
  pointer-events: none;
}
/* Placed by its transform alone. */
.funkeln-fly {
  position: absolute;
  left: 0;
  top: 0;
  display: block;
  will-change: transform;
}
/* Centred on its point. */
.funkeln-spark {
  position: absolute;
  left: calc(var(--spark) / -2);
  top: calc(var(--spark) / -2);
  display: flex;
  will-change: transform, opacity;
}

.member-note-enter-active {
  transition: opacity var(--duration-standard) ease-out;
}
.member-note-leave-active {
  transition: opacity var(--duration-exit) ease-in;
}
.member-note-enter-from,
.member-note-leave-to {
  opacity: 0;
}

/* Reduce Motion: the press only inks, the button does not move. */
@media (prefers-reduced-motion: reduce) {
  .funkeln-pill,
  .funkeln-pill[data-pressed] {
    transform: none;
    transition: none;
  }
}
</style>
