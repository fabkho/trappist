<script setup lang="ts">
import { member } from '~/copy/member'
import {
  SERVER_MS,
  useProtoSettings,
  within,
  type ConnectState,
  type Cue,
  type CueKind,
  type Geo,
  type ProtoOption,
  type Stage,
} from './-proto'
import ProtoMap from './ProtoMap.vue'

/**
 * One iPhone-sized phone (393 × 852): the map, dimmed, and over it the profile
 * sheet at `medium` — grabber, face at 96, name in Lora italic, "34 · Leipzig",
 * the first Kacheln, and the pinned connect area. The whole journey runs here:
 * Verbinden → (request, ≈650 ms, refused when failing) → Angefragt → her yes →
 * Nachricht, and the way back over the question. The option draws the button
 * and anything that leaves it; the phone keeps the state, the question, the
 * sentence under the button and the refusal. No request is made.
 */
const props = defineProps<{ option: ProtoOption }>()

const settings = useProtoSettings()
const k = computed(() => 1 / settings.speed.value)
const calm = computed(() => settings.calm.value)

const HER = { id: 'm-johanna', name: 'Johanna', meta: '34 · Leipzig' }
const RATE_LIMIT =
  'Du hast in den letzten 24 Stunden schon 20 Anfragen geschickt. Bitte versuch es später noch einmal.'
const CONNECTED = 'Ihr seid jetzt verbunden.'
const BODY = {
  weekends: ['Lesewochenende im Harz · Mai 2025', 'Winterlesen an der Ostsee · Januar 2026'],
  genres: ['Literarische Romane', 'Krimis', 'Memoir'],
  hate: [{ title: 'Fifty Shades of Grey', author: null }],
  top: [
    { title: 'Die Wand', author: 'Marlen Haushofer' },
    { title: 'Stoner', author: 'John Williams' },
  ],
  about: 'Ich lese am liebsten morgens, mit Tee, bevor alle wach sind.',
}

const state = ref<ConnectState>('none')
const cue = ref<Cue>({ kind: 'reset', n: 0 })
const sending = ref(false)
const banner = ref(false)
const pressed = ref(false)
const tap = ref<{ x: number; y: number } | null>(null)

const screen = useTemplateRef<HTMLElement>('screen')
const area = useTemplateRef<HTMLElement>('area')
const slot = useTemplateRef<HTMLElement>('slot')
const avatar = useTemplateRef<HTMLElement>('avatar')

const ids = { sky: `pc-sky-${props.option.id}`, halo: `pc-halo-${props.option.id}` }

const hint = computed(() => {
  if (state.value === 'requested') return member.connect.requestedHint
  if (state.value === 'withdraw') return member.connect.withdrawAsk
  if (state.value === 'connected') return CONNECTED
  return ''
})
const label = computed(() => {
  if (state.value === 'none') return member.connect.none
  if (state.value === 'connected') return member.connect.message
  return member.connect.requested
})

// ------------------------------------------------------------------ geometry

/** The screen may be zoomed (Vergleich): measure in the phone's own pixels. */
function scale() {
  const rect = screen.value?.getBoundingClientRect()
  return rect && rect.width ? rect.width / 393 : 1
}

function geo(): Geo {
  const s = scale()
  const box = within(slot.value, screen.value, s)
  const face = within(avatar.value, screen.value, s)
  return {
    area: within(area.value, screen.value, s),
    button: box,
    avatar: { x: face.x + face.width / 2, y: face.y + face.height / 2, r: face.width / 2 },
    tap: tap.value ?? { x: box.x + box.width / 2, y: box.y + box.height / 2 },
  }
}

const stage: Stage = { sky: `#${ids.sky}`, halo: `#${ids.halo}`, avatar: () => avatar.value, geo, scale }

// ------------------------------------------------------------------ the journey

let run = 0
function wait(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms * k.value))
}
function send(kind: CueKind) {
  cue.value = { kind, n: cue.value.n + 1 }
}

async function request() {
  const id = ++run
  banner.value = false
  sending.value = true
  // Optimistic, like the store: the state is already "Angefragt".
  state.value = 'requested'
  send('request')
  await wait(SERVER_MS)
  if (id !== run) return
  sending.value = false
  if (settings.fail.value) {
    state.value = 'none'
    send('fail')
    banner.value = true
    return
  }
  send('sent')
}

function main() {
  if (sending.value) return
  if (state.value === 'none') request()
  else if (state.value === 'requested') ask()
}
function ask() {
  banner.value = false
  state.value = 'withdraw'
  send('ask')
}
function keep() {
  state.value = 'requested'
  send('keep')
}
function withdraw() {
  state.value = 'none'
  send('withdraw')
}

const canAccept = computed(() => !sending.value && (state.value === 'requested' || state.value === 'withdraw'))
function accept() {
  if (!canAccept.value) return
  ++run
  banner.value = false
  state.value = 'connected'
  send('accept')
}

function reset() {
  ++run
  sending.value = false
  banner.value = false
  pressed.value = false
  tap.value = null
  state.value = 'none'
  send('reset')
}

// ------------------------------------------------------------------ the press

let pressedAt = 0
let release: ReturnType<typeof setTimeout> | undefined

function down(event: PointerEvent) {
  if (sending.value || event.button > 0) return
  const rect = screen.value?.getBoundingClientRect()
  if (rect) {
    const s = scale()
    tap.value = { x: (event.clientX - rect.left) / s, y: (event.clientY - rect.top) / s }
  }
  clearTimeout(release)
  pressed.value = true
  pressedAt = performance.now()
}
function up() {
  if (!pressed.value) return
  // "Andrücken": a fast tap is held for `quick`, so the press is always seen.
  const rest = 150 * k.value - (performance.now() - pressedAt)
  clearTimeout(release)
  if (rest > 0) release = setTimeout(() => (pressed.value = false), rest)
  else pressed.value = false
}
function click(event: MouseEvent) {
  // A keyboard "click" has no pointer: it starts from the middle.
  if (event.detail === 0) tap.value = null
  main()
}

/** Vergleich: the same tap, in the middle of the button, in every phone. */
async function play() {
  if (sending.value || state.value === 'connected') return
  tap.value = null
  pressed.value = true
  await wait(150)
  pressed.value = false
  main()
}

onBeforeUnmount(() => clearTimeout(release))

defineExpose({ play, accept, reset, keep, withdraw, canAccept, state })
</script>

<template>
  <div
    class="pc-device"
    :data-testid="`protoConnect.phone.${option.id}`"
    :data-state="state"
    :data-sending="sending || undefined"
  >
    <div ref="screen" class="pc-screen" :class="calm ? 'pc-calm' : ''">
      <ProtoMap />
      <div class="absolute inset-0 bg-ink/35" aria-hidden="true" />

      <!-- Status bar and Dynamic Island, so the frame reads as a phone. -->
      <div class="pc-status" aria-hidden="true">
        <span class="pc-time">9:41</span>
        <span class="pc-island" />
        <span class="pc-icons">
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

      <!-- The sheet at `medium`: half the screen, `surface`, the large top radius. -->
      <section class="pc-sheet" role="dialog" :aria-label="member.sheetLabel(HER.name)">
        <div class="relative z-1 flex shrink-0 justify-center pt-sm pb-xs" aria-hidden="true">
          <span class="h-xs w-xl rounded-pill bg-outline" />
        </div>

        <div class="min-h-0 flex-1">
          <header class="flex flex-col items-center px-screen pt-sm text-center">
            <div class="relative">
              <div :id="ids.halo" class="pc-halo" aria-hidden="true" />
              <div ref="avatar" class="relative z-1 flex">
                <ProfileAvatar :member-id="HER.id" :name="HER.name" size="xl" />
              </div>
            </div>
            <h2 class="relative z-1 mt-sm font-serif text-title font-medium text-ink italic">{{ HER.name }}</h2>
            <p class="relative z-1 text-label text-ink-muted tabular-nums">{{ HER.meta }}</p>
          </header>
          <div class="relative z-1 px-screen pt-md">
            <ProfileBody
              layout="kacheln"
              :weekends="BODY.weekends"
              :genres="BODY.genres"
              :hate="BODY.hate"
              :top="BODY.top"
              :about="BODY.about"
            />
          </div>
        </div>

        <!-- The pinned action area (MemberConnect.vue): unboxed, the hairline above it. -->
        <div
          ref="area"
          class="pc-area"
          role="group"
          :aria-label="member.connect.area"
          :data-testid="`protoConnect.area.${option.id}`"
        >
          <Transition name="pc-note">
            <div v-if="banner" class="absolute inset-x-0 bottom-full px-screen pb-sm" @click="banner = false">
              <ErrorBanner :data-testid="`protoConnect.error.${option.id}`">{{ RATE_LIMIT }}</ErrorBanner>
            </div>
          </Transition>

          <div class="grid">
            <div ref="slot" class="pc-layer" :data-active="state !== 'withdraw' || undefined" :inert="state === 'withdraw'">
              <button
                type="button"
                class="pc-press"
                :data-pressed="pressed || undefined"
                :aria-label="label"
                :aria-busy="sending || undefined"
                :data-testid="`protoConnect.button.${option.id}`"
                @pointerdown="down"
                @pointerup="up"
                @pointercancel="up"
                @pointerleave="up"
                @click="click"
              >
                <component
                  :is="option.component"
                  :state="state"
                  :cue="cue"
                  :pressed="pressed"
                  :calm="calm"
                  :k="k"
                  :stage="stage"
                />
              </button>
            </div>

            <!-- The question before taking the request back. -->
            <div class="pc-layer" :data-active="state === 'withdraw' || undefined" :inert="state !== 'withdraw'">
              <div class="flex items-center gap-sm">
                <AppButton
                  tone="secondary"
                  :block="false"
                  class="flex-1"
                  :data-testid="`protoConnect.keep.${option.id}`"
                  @click="keep"
                >
                  {{ member.connect.withdrawKeep }}
                </AppButton>
                <AppButton
                  tone="destructive"
                  :block="false"
                  class="flex-1"
                  :data-testid="`protoConnect.withdraw.${option.id}`"
                  @click="withdraw"
                >
                  {{ member.connect.withdraw }}
                </AppButton>
              </div>
            </div>
          </div>

          <div class="pc-hint mt-sm text-center text-caption text-ink-faint">
            <Transition name="pc-x">
              <p :key="hint">{{ hint }}</p>
            </Transition>
          </div>
        </div>
      </section>

      <!-- Over everything but the status bar: where things that leave the button travel. -->
      <div :id="ids.sky" class="pc-sky" aria-hidden="true" />

      <span class="pc-home" aria-hidden="true" />
    </div>
  </div>
</template>

<style scoped>
/* The device: a 393 × 852 screen in a thin ink bezel. */
.pc-device {
  width: calc(393px + 2 * 10px);
  height: calc(852px + 2 * 10px);
  padding: 10px;
  border-radius: 64px;
  background: var(--color-ink);
  box-shadow: 0 24px 60px color-mix(in srgb, var(--color-ink) 18%, transparent);
}
.pc-screen {
  position: relative;
  width: 393px;
  height: 852px;
  overflow: hidden;
  border-radius: 54px;
  background: var(--color-surface);
  isolation: isolate;
}

.pc-status {
  position: absolute;
  inset: 0 0 auto;
  z-index: 40;
  height: 54px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 32px 0 48px;
  color: var(--color-ink);
  pointer-events: none;
}
.pc-time {
  font-weight: 600;
  font-size: 16px;
}
.pc-icons {
  display: flex;
  gap: 6px;
  align-items: center;
}
.pc-island {
  position: absolute;
  left: 50%;
  top: 11px;
  width: 124px;
  height: 36px;
  margin-left: -62px;
  border-radius: 999px;
  background: #000;
}
.pc-home {
  position: absolute;
  left: 50%;
  bottom: 8px;
  z-index: 40;
  width: 134px;
  height: 5px;
  margin-left: -67px;
  border-radius: 999px;
  background: var(--color-ink);
  pointer-events: none;
}

/* MemberSheet at `medium`: half the screen, a screen's `surface`. Its own
   stacking context, so the halo lies on the sheet and under its content. */
.pc-sheet {
  position: absolute;
  inset: auto 0 0;
  z-index: 10;
  height: 426px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  isolation: isolate;
  border-radius: var(--radius-sheet-large) var(--radius-sheet-large) 0 0;
  background: var(--color-surface);
  box-shadow: var(--shadow-chrome);
}

/* Behind her face, centred on it: the option's head layer. */
.pc-halo {
  position: absolute;
  left: 50%;
  top: 50%;
  z-index: 0;
  width: 0;
  height: 0;
}

/* MemberConnect, with the iPhone's 34 px home-indicator inset instead of env(). */
.pc-area {
  position: relative;
  z-index: 10;
  flex-shrink: 0;
  padding: var(--spacing-md) var(--spacing-screen) calc(34px + var(--spacing-md));
  border-top: var(--stroke-hairline) solid color-mix(in srgb, var(--color-outline) 50%, transparent);
  background: var(--color-surface);
}

.pc-sky {
  position: absolute;
  inset: 0;
  z-index: 30;
  overflow: hidden;
  pointer-events: none;
}

/* The two layers of the area share one grid cell (MemberConnect.vue). */
.pc-layer {
  grid-area: 1 / 1;
  opacity: 0;
  visibility: hidden;
  transition:
    opacity calc(var(--duration-exit) * var(--k)) ease-in,
    visibility 0s linear calc(var(--duration-exit) * var(--k));
}
.pc-layer[data-active] {
  opacity: 1;
  visibility: visible;
  transition:
    opacity calc(var(--duration-standard) * var(--k)) ease-out,
    visibility 0s;
}

/* "Andrücken" (AppButton): sinks under the finger over `quick`, settles back
   over `standard` easeOutQuint. Reduce Motion: only the ink. */
.pc-press {
  display: block;
  width: 100%;
  border-radius: var(--radius-pill);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
  user-select: none;
  -webkit-user-select: none;
  transition: transform calc(var(--duration-standard) * var(--k)) cubic-bezier(0.22, 1, 0.36, 1);
}
.pc-press[data-pressed] {
  transform: translateY(1px) scale(0.97);
  transition-duration: calc(var(--duration-quick) * var(--k));
  transition-timing-function: cubic-bezier(0, 0, 0.58, 1);
}
.pc-press:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: 2px;
}
.pc-calm .pc-press,
.pc-calm .pc-press[data-pressed] {
  transform: none;
  transition: none;
}

/* The sentence under the button: one line, crossfaded. */
.pc-hint {
  display: grid;
  min-height: var(--text-caption--line-height);
}
.pc-hint > p {
  grid-area: 1 / 1;
}
.pc-x-enter-active {
  transition: opacity calc(var(--duration-standard) * var(--k)) ease-out calc(var(--duration-quick) * var(--k));
}
.pc-x-leave-active {
  transition: opacity calc(var(--duration-exit) * var(--k)) ease-in;
}
.pc-x-enter-from,
.pc-x-leave-to {
  opacity: 0;
}

.pc-note-enter-active {
  transition: opacity calc(var(--duration-standard) * var(--k)) ease-out;
}
.pc-note-leave-active {
  transition: opacity calc(var(--duration-exit) * var(--k)) ease-in;
}
.pc-note-enter-from,
.pc-note-leave-to {
  opacity: 0;
}
</style>
