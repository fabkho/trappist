<script setup lang="ts">
import { useProtoSettings, type Phase, type Variant } from './-proto'
import ProtoMockStep from './ProtoMockStep.vue'

/**
 * One iPhone-sized phone (393 × 852) with a static wizard in it, and the whole
 * sequence of a tap on "Weiter": press → simulated save (≈600 ms, ≈2 s when
 * slow, refused when failing) → the step slides through. The button itself is
 * the variant's; the phone tells it which phase it is in. No request is made.
 */
const props = defineProps<{ variant: Variant }>()

const settings = useProtoSettings()
const k = computed(() => 1 / settings.speed.value)
const calm = computed(() => settings.calm.value)

const STEPS = [
  {
    title: 'Über dich',
    lead: 'Nur das Nötigste: wie du heißt, wann du geboren bist und wo du wohnst.',
  },
  {
    title: 'Dein Foto',
    lead: 'Ein Foto macht es leichter, dich auf der Karte wiederzuerkennen. Du kannst es jederzeit ändern.',
  },
  {
    title: 'Wochenenden und Genre',
    lead: 'Wo wir uns schon begegnet sein könnten, und was du am liebsten liest.',
  },
  {
    title: 'Deine Top 3',
    lead: 'Die Bücher, die du allen in die Hand drücken würdest. Eins reicht für den Anfang.',
  },
  {
    title: 'Nicht meins',
    lead: 'Bis zu drei Bücher, mit denen du nichts anfangen konntest. Das darf auch leer bleiben.',
  },
  {
    title: 'Über mich',
    lead: 'Ein paar Sätze, die die anderen über dich lesen. Wie du liest, was dich gerade beschäftigt.',
  },
]
const OPTIONAL = new Set([1, 4, 5])
const FAILED = 'Keine Verbindung. Bitte versuch es noch einmal, wenn du wieder online bist.'

const step = ref(0)
const direction = ref<'forward' | 'back'>('forward')
const phase = ref<Phase>('idle')
const pressed = ref(false)
const banner = ref(false)
const tap = ref<{ x: number; y: number } | null>(null)
const origin = ref<{ x: number; y: number; width: number; height: number } | null>(null)

const screen = useTemplateRef<HTMLElement>('screen')
const slot = useTemplateRef<HTMLElement>('slot')

const busy = computed(() => phase.value !== 'idle' && phase.value !== 'error')
const tertiary = computed(() => {
  if (OPTIONAL.has(step.value)) return 'Überspringen'
  return step.value > 0 ? 'Zurück' : null
})

// The transition the step content runs. Reduce Motion: a crossfade for all.
const transitionName = computed(() =>
  calm.value ? 'pw-fade' : `pw-${props.variant.transition}-${direction.value}`,
)
const transitionMode = computed(() =>
  props.variant.transition === 'turn' && !calm.value ? undefined : 'out-in',
)

// ------------------------------------------------------------------ timing

let run = 0
function wait(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms * k.value))
}

let entered: (() => void) | null = null
function onAfterEnter() {
  entered?.()
  entered = null
}
function stepChange(to: number, way: 'forward' | 'back') {
  direction.value = way
  return new Promise<void>((resolve) => {
    entered = resolve
    step.value = to
    // A transition that never ends (a hidden tab) must not lock the phone.
    setTimeout(resolve, 3000 * k.value)
  })
}

// ------------------------------------------------------------------ input

/** The screen may be zoomed (Vergleich): measure in the phone's own pixels. */
function scale() {
  const rect = screen.value?.getBoundingClientRect()
  return rect && rect.width ? rect.width / 393 : 1
}

function measure(clientX?: number, clientY?: number) {
  const box = slot.value?.getBoundingClientRect()
  const frame = screen.value?.getBoundingClientRect()
  if (!box || !frame) return
  const s = scale()
  const width = box.width / s
  const height = box.height / s
  origin.value = {
    x: (box.left - frame.left) / s,
    y: (box.top - frame.top) / s,
    width,
    height,
  }
  tap.value =
    clientX == null || clientY == null
      ? { x: width / 2, y: height / 2 }
      : { x: (clientX - box.left) / s, y: (clientY - box.top) / s }
}

function onDown(event: PointerEvent) {
  if (busy.value) return
  measure(event.clientX, event.clientY)
  pressed.value = true
}
function onUp() {
  pressed.value = false
}
function onClick(event: MouseEvent) {
  if (busy.value) return
  // A keyboard "click" has no pointer: it starts from the middle.
  if (event.detail === 0 || !tap.value) measure()
  next()
}

async function next() {
  const id = ++run
  pressed.value = false
  banner.value = false
  phase.value = 'saving'
  await wait(settings.slow.value ? 2000 : 600)
  if (id !== run) return

  if (settings.fail.value) {
    phase.value = 'error'
    banner.value = true
    await wait(props.variant.errorHold)
    if (id !== run) return
    phase.value = 'idle'
    return
  }

  phase.value = 'success'
  await wait(props.variant.successHold)
  if (id !== run) return
  phase.value = 'advancing'
  await stepChange((step.value + 1) % STEPS.length, 'forward')
  if (id !== run) return
  phase.value = 'arrived'
  await wait(props.variant.arriveHold)
  if (id !== run) return
  phase.value = 'idle'
  tap.value = null
}

async function back() {
  if (busy.value || step.value === 0) return
  const id = ++run
  banner.value = false
  phase.value = 'idle'
  await stepChange(step.value - 1, 'back')
  if (id !== run) return
}

async function skip() {
  if (busy.value) return
  if (tertiary.value === 'Zurück') return back()
  ++run
  banner.value = false
  await stepChange((step.value + 1) % STEPS.length, 'forward')
}

/** Vergleich: the same tap, in the middle of the button, in every phone. */
async function play() {
  if (busy.value) return
  measure()
  pressed.value = true
  await wait(140)
  pressed.value = false
  next()
}

/** Back to the first step, at once. */
function reset() {
  ++run
  entered = null
  pressed.value = false
  banner.value = false
  phase.value = 'idle'
  tap.value = null
  direction.value = 'back'
  step.value = 0
}

defineExpose({ play, back, reset })
</script>

<template>
  <div class="pw-device" :data-testid="`protoWeiter.phone.${variant.id}`" :data-phase="phase">
    <div ref="screen" class="pw-screen" :class="calm ? 'pw-calm' : ''">
      <!-- Status bar and Dynamic Island, so the frame reads as a phone. -->
      <div class="pw-status" aria-hidden="true">
        <span class="pw-time">9:41</span>
        <span class="pw-island" />
        <span class="pw-icons">
          <svg width="18" height="12" viewBox="0 0 18 12" fill="currentColor">
            <rect x="0" y="8" width="3" height="4" rx="1" />
            <rect x="5" y="5.5" width="3" height="6.5" rx="1" />
            <rect x="10" y="3" width="3" height="9" rx="1" />
            <rect x="15" y="0" width="3" height="12" rx="1" />
          </svg>
          <svg width="26" height="12" viewBox="0 0 26 12" fill="none">
            <rect x="0.5" y="0.5" width="22" height="11" rx="3.5" stroke="currentColor" opacity="0.4" />
            <rect x="2" y="2" width="17" height="8" rx="2" fill="currentColor" />
            <rect x="24" y="4" width="1.5" height="4" rx="0.75" fill="currentColor" opacity="0.4" />
          </svg>
        </span>
      </div>

      <main class="pw-main">
        <header class="shrink-0">
          <div class="flex h-(--size-touch) items-center justify-between">
            <button
              v-if="step > 0"
              type="button"
              class="-ml-md flex size-(--size-touch) items-center justify-center rounded-pill text-ink"
              aria-label="Zurück"
              data-testid="protoWeiter.back"
              @click="back"
            >
              <WizardIcon name="chevronLeft" />
            </button>
            <span v-else />
            <span class="text-caption text-ink-faint tabular-nums">
              Schritt {{ step + 1 }} von {{ STEPS.length }}
            </span>
          </div>
          <div class="mt-xs flex gap-xs">
            <span
              v-for="segment in STEPS.length"
              :key="segment"
              class="h-xs flex-1 overflow-hidden rounded-pill bg-surface-high"
            >
              <span
                class="pw-segment block h-full origin-left rounded-pill bg-accent"
                :class="segment <= step + 1 ? 'scale-x-100' : 'scale-x-0'"
              />
            </span>
          </div>
        </header>

        <div class="pw-body" :class="`pw-body-${variant.transition}`">
          <Transition :name="transitionName" :mode="transitionMode" @after-enter="onAfterEnter">
            <div :key="step" class="pw-page">
              <h1 class="font-serif text-title font-medium text-ink italic">
                {{ STEPS[step]!.title }}
              </h1>
              <p class="mt-sm text-body text-ink-muted">{{ STEPS[step]!.lead }}</p>
              <div class="mt-lg">
                <Transition name="pw-arrive">
                  <ErrorBanner v-if="banner" class="mb-md" data-testid="protoWeiter.error">
                    {{ FAILED }}
                  </ErrorBanner>
                </Transition>
                <ProtoMockStep :step="step" />
              </div>
            </div>
          </Transition>
        </div>

        <!-- The button area does not grow with the tertiary action: the button
             keeps its place on every step (it is held free on the first one). -->
        <footer class="pw-footer">
          <div
            ref="slot"
            class="relative"
            @pointerdown="onDown"
            @pointerup="onUp"
            @pointercancel="onUp"
            @pointerleave="onUp"
            @click="onClick"
          >
            <component
              :is="variant.button"
              :phase="phase"
              :pressed="pressed"
              label="Weiter"
              :tap="tap"
              :origin="origin"
              :calm="calm"
              :k="k"
            />
          </div>
          <button
            type="button"
            class="mt-xs flex h-(--size-touch) w-full items-center justify-center rounded-pill text-label font-medium text-accent disabled:text-ink-faint"
            :class="tertiary ? '' : 'invisible'"
            :disabled="busy"
            data-testid="protoWeiter.tertiary"
            @click="skip"
          >
            {{ tertiary ?? 'Zurück' }}
          </button>
        </footer>
      </main>

      <span class="pw-home" aria-hidden="true" />
    </div>
  </div>
</template>

<style scoped>
/* The device: a 393 × 852 screen in a thin ink bezel. */
.pw-device {
  width: calc(393px + 2 * 10px);
  height: calc(852px + 2 * 10px);
  padding: 10px;
  border-radius: 64px;
  background: var(--color-ink);
  box-shadow: 0 24px 60px color-mix(in srgb, var(--color-ink) 18%, transparent);
}
.pw-screen {
  position: relative;
  width: 393px;
  height: 852px;
  overflow: hidden;
  border-radius: 54px;
  background: var(--color-surface);
  /* Makes the screen the containing block of `position: fixed`, so an effect
     can cover the screen and nothing outside it. */
  transform: translateZ(0);
}

.pw-status {
  position: absolute;
  inset: 0 0 auto;
  z-index: 30;
  height: 54px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 32px 0 48px;
  color: var(--color-ink);
  pointer-events: none;
}
.pw-time {
  font-weight: 600;
  font-size: 16px;
}
.pw-icons {
  display: flex;
  gap: 6px;
  align-items: center;
}
.pw-island {
  position: absolute;
  left: 50%;
  top: 11px;
  width: 124px;
  height: 36px;
  margin-left: -62px;
  border-radius: 999px;
  background: #000;
}
.pw-home {
  position: absolute;
  left: 50%;
  bottom: 8px;
  z-index: 30;
  width: 134px;
  height: 5px;
  margin-left: -67px;
  border-radius: 999px;
  background: var(--color-ink);
  pointer-events: none;
}

/* WizardFrame, with the iPhone's safe areas (59 top, 34 bottom) instead of env(). */
.pw-main {
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: calc(59px + var(--spacing-sm)) var(--spacing-screen) calc(34px + var(--spacing-sm));
}
.pw-body {
  position: relative;
  flex: 1;
  margin: 0 calc(-1 * var(--spacing-screen));
  padding: 0 var(--spacing-screen);
  overflow: hidden;
}
.pw-page {
  position: relative;
  display: flex;
  flex-direction: column;
  padding: var(--spacing-lg) 0;
  background: var(--color-surface);
}
.pw-footer {
  position: relative;
  z-index: 10;
  flex-shrink: 0;
  margin: 0 calc(-1 * var(--spacing-screen));
  padding: var(--spacing-md) var(--spacing-screen) 0;
  border-top: var(--stroke-hairline) solid color-mix(in srgb, var(--color-outline) 60%, transparent);
  background: var(--color-surface);
}

.pw-segment {
  transition: transform calc(var(--duration-gentle) * var(--k)) cubic-bezier(0.34, 1.4, 0.64, 1);
}
.pw-calm .pw-segment {
  transition: none;
}

/* ---- Slide-through (docs/MOTION.md), as in WizardFrame. */
.pw-slide-forward-enter-active,
.pw-slide-back-enter-active,
.pw-pull-forward-enter-active,
.pw-pull-back-enter-active {
  transition:
    opacity calc(var(--duration-gentle) * var(--k)) cubic-bezier(0.22, 1, 0.36, 1),
    transform calc(var(--duration-gentle) * var(--k)) cubic-bezier(0.22, 1, 0.36, 1);
}
.pw-slide-forward-leave-active,
.pw-slide-back-leave-active,
.pw-pull-forward-leave-active,
.pw-pull-back-leave-active {
  transition:
    opacity calc(var(--duration-exit) * var(--k)) cubic-bezier(0.32, 0, 0.67, 0),
    transform calc(var(--duration-exit) * var(--k)) cubic-bezier(0.32, 0, 0.67, 0);
}
.pw-slide-forward-enter-from,
.pw-slide-back-leave-to {
  opacity: 0;
  transform: translateX(var(--spacing-lg));
}
.pw-slide-forward-leave-to,
.pw-slide-back-enter-from {
  opacity: 0;
  transform: translateX(calc(-1 * var(--spacing-lg)));
}

/* ---- Pull: the arrow's direction, twice the distance; the old step is drawn
   off after the arrow, the new one follows it in. */
.pw-pull-forward-enter-from,
.pw-pull-back-leave-to {
  opacity: 0;
  transform: translateX(var(--spacing-xxl));
}
.pw-pull-forward-leave-to,
.pw-pull-back-enter-from {
  opacity: 0;
  transform: translateX(calc(-1 * var(--spacing-xxl)));
}

/* ---- Turn: the step is a page of the book. Forward, it lifts off its left
   edge and turns away, the next page already lies underneath; back, the page
   turns in on top of the one that was there. */
.pw-body-turn {
  perspective: 1400px;
}
.pw-turn-forward-leave-active,
.pw-turn-back-leave-active {
  position: absolute;
  inset: 0 var(--spacing-screen);
}
.pw-turn-forward-leave-active,
.pw-turn-back-enter-active {
  z-index: 2;
  transform-origin: left center;
  backface-visibility: hidden;
  transition: transform calc(560ms * var(--k)) cubic-bezier(0.45, 0.05, 0.3, 1);
}
.pw-turn-forward-leave-active::after,
.pw-turn-back-enter-active::after {
  content: '';
  position: absolute;
  inset: 0;
  background: var(--color-ink);
  opacity: 0;
  pointer-events: none;
  transition: opacity calc(560ms * var(--k)) cubic-bezier(0.45, 0.05, 0.3, 1);
}
.pw-turn-forward-leave-to,
.pw-turn-back-enter-from {
  transform: rotateY(-100deg);
}
.pw-turn-forward-leave-to::after,
.pw-turn-back-enter-from::after {
  opacity: 0.22;
}
/* The page underneath sits in the turning page's shadow and comes out of it. */
.pw-turn-forward-enter-active,
.pw-turn-back-leave-active {
  z-index: 1;
  transition: opacity calc(560ms * var(--k)) ease-out;
}
.pw-turn-forward-enter-from,
.pw-turn-back-leave-to {
  opacity: 0.55;
}

/* ---- Reduce Motion: a crossfade, `gentle` becomes `standard`. */
.pw-fade-enter-active {
  transition: opacity calc(var(--duration-standard) * var(--k)) ease-out;
}
.pw-fade-leave-active {
  transition: opacity calc(var(--duration-exit) * var(--k)) ease-in;
}
.pw-fade-enter-from,
.pw-fade-leave-to {
  opacity: 0;
}

/* The error banner arrives (MOTION.md "Arrive"). */
.pw-arrive-enter-active {
  transition:
    opacity calc(var(--duration-standard) * var(--k)) ease-out,
    transform calc(var(--duration-standard) * var(--k)) cubic-bezier(0.33, 1, 0.68, 1);
}
.pw-arrive-enter-from {
  opacity: 0;
  transform: translateY(8px);
}
.pw-calm .pw-arrive-enter-from {
  transform: none;
}
</style>
