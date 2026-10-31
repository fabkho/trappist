<script setup lang="ts">
import { map as copy } from '~/copy/map'
import { weekendLabel } from '~/copy/volumes'
import type { MapMember } from '~/data/members'
import { useMapStore, type Camera } from '~/stores/map'
import { useProfileStore } from '~/stores/profile'
import { keepInsets } from './insets'

/**
 * Karte for a complete profile (SPEC.md §4.3, docs/DESIGN.md §8): the map from
 * edge to edge, up under the status bar; the weekend filter floats over it at
 * the top as single chips, no band; "Zu meinem Ort" and the attribution above
 * the tab bar. A member's face opens her sheet
 * (`?mitglied=<id>`, which the tab layout's sheet host answers); her own face
 * opens Profil.
 */
const store = useMapStore()
const profile = useProfileStore()
const route = useRoute()
const router = useRouter()

const band = ref<HTMLElement | null>(null)
const canvas = ref<{ locate: () => void; centre: () => void; resize: () => void } | null>(null)
/** The map could not be drawn: its code did not load (`load`, retried with the banner) or no WebGL. */
const broken = ref<'load' | 'webgl' | null>(null)
const unavailable = computed(() => broken.value === 'webgl')
/** A fresh canvas after "Erneut laden", when the map's own code had failed to load. */
const attempt = ref(0)

// What the camera keeps clear, and the place names stay out of: the chip row
// above; below, everything that floats over the map (locate, the empty state,
// the attribution), which sits on the tab bar.
const bottom = ref<HTMLElement | null>(null)
const insets = ref({ top: 0, bottom: 0 })
/**
 * Measures the chrome's room (`insets.ts`). Nothing is measured while the page is away or has no
 * layout: a detached page reads zeros, and iOS hands out numbers below the viewport once its toolbar or
 * the keyboard has moved (`bottom < 0`), which the camera cannot take at all. The last good value stays.
 */
function measure() {
  if (!active) return
  const next = keepInsets(insets.value, band.value, bottom.value, window.innerHeight)
  if (next.top !== insets.value.top || next.bottom !== insets.value.bottom) insets.value = next
}

// The canvas waits until the store is hers (`open` forgets another member's
// faces first), so nobody else's map ever flashes up.
const opened = ref(false)

// Karte stays in memory across tab switches (`definePageMeta({ keepalive: true })` on the page): the
// map, its tiles, its camera and its faces are the same ones when she comes back. While the page is
// away its DOM is detached, where every measurement reads zero, so nothing here may measure or load
// until it is activated again (`measure` guards itself on `active`).
let active = true
let entered = false

/** Opens the map for the signed-in member: first visit and every return alike. */
async function enter() {
  measure()
  const id = profile.profile?.id
  if (!id) return
  const pending = store.open(id)
  opened.value = true
  await pending
}

let observer: ResizeObserver | undefined
onMounted(() => {
  observer = new ResizeObserver(measure)
  if (band.value) observer.observe(band.value)
  if (bottom.value) observer.observe(bottom.value)
  window.addEventListener('resize', measure)
  window.addEventListener('online', onOnline)
  void enter()
})

onActivated(() => {
  active = true
  // The first activation is the mount's own, which has just entered.
  if (!entered) {
    entered = true
    return
  }
  // The container may have another size than when she left (a rotation, the keyboard, the browser's
  // toolbars); the map reads it again, the chrome is measured again, and the members refresh quietly.
  nextTick(() => {
    measure()
    canvas.value?.resize()
  })
  void enter()
})

onDeactivated(() => {
  active = false
})

// The member changed under a kept map (sign-out, another member signing in): it must not outlive her.
// The canvas goes at once; the next visit opens a fresh one (`enter`).
watch(
  () => profile.profile?.id,
  (id, previous) => {
    if (previous && id !== previous) opened.value = false
  },
)

onBeforeUnmount(() => {
  observer?.disconnect()
  window.removeEventListener('resize', measure)
  window.removeEventListener('online', onOnline)
})

/** Coming back online reloads the members, for the map on screen only. */
function onOnline() {
  if (active) retry()
}

function retry() {
  if (broken.value === 'load') {
    broken.value = null
    attempt.value++
  }
  void store.load()
}

function open(member: MapMember) {
  if (member.isMe) {
    void router.push('/profil')
    return
  }
  // Replace, not push: tapping through faces must not fill the back button.
  void router.replace({ query: { ...route.query, mitglied: member.id } })
}

function ready() {
  store.dropped = true
  if (store.lonely) canvas.value?.centre()
}

function remember(camera: Camera) {
  store.camera = camera
}

const filtered = computed(() => store.weekendId !== null)
/** How the weekend the map is filtered on reads: its title, else „Volume N“. */
const filteredLabel = computed(() => {
  const weekend = store.weekends.find((w) => w.id === store.weekendId)
  return weekend ? weekendLabel(weekend) : ''
})


// Alone on the map, the empty state takes the lower half: her face moves up into
// the open part so it is never under the card.
watch(
  () => [store.lonely, insets.value] as const,
  ([lonely]) => {
    if (lonely) nextTick(() => canvas.value?.centre())
  },
)
</script>

<template>
  <div class="fixed inset-0 overflow-hidden bg-surface">
    <h1 class="sr-only">{{ copy.title }}</h1>

    <MapCanvas
      v-if="opened && !broken"
      :key="attempt"
      ref="canvas"
      :members="store.visible"
      :camera="store.camera"
      :insets="insets"
      :drop-first="!store.dropped"
      :lonely="store.lonely"
      @open="open"
      @camera="remember"
      @ready="ready"
      @failed="broken = $event"
    />

    <div ref="band" class="map-band pointer-events-none absolute inset-x-0 top-0 z-10">
      <MapFilter :weekends="store.chips" :selected="store.weekendId" :own="store.own" @select="store.select" />
    </div>

    <div class="map-below-band pointer-events-none absolute inset-x-0 z-10 px-screen" :style="{ top: `${insets.top}px` }">
      <div
        v-if="store.error || broken"
        class="pointer-events-auto mt-sm flex items-center gap-sm rounded-md bg-error-soft py-xs pr-xs pl-md shadow-float"
        role="alert"
        data-testid="karte.error"
      >
        <p class="flex-1 text-caption text-ink">{{ broken ? copy.broken[broken] : store.error }}</p>
        <button
          v-if="!unavailable"
          type="button"
          class="min-h-(--size-touch) shrink-0 rounded-pill px-sm text-subhead font-medium text-ink underline decoration-ink-ghost underline-offset-4 focus-visible:outline-2 focus-visible:outline-accent"
          data-testid="karte.retry"
          @click="retry"
        >
          {{ copy.error.retry }}
        </button>
      </div>
    </div>

    <div ref="bottom" class="map-bottom pointer-events-none absolute inset-x-0 z-10 flex flex-col gap-sm">
      <!-- Libellus' round glass button for chrome over content, with the float shadow it
           needs over a busy map. -->
      <UiRoundButton
        v-if="store.me && !broken"
        :label="copy.locate"
        class="locate pointer-events-auto self-end"
        data-testid="karte.locate"
        @click="canvas?.locate()"
      >
        <svg
          class="size-(--spacing-ml)"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="4" />
          <path d="M12 3v2.4M12 18.6V21M21 12h-2.4M5.4 12H3" />
        </svg>
      </UiRoundButton>

      <div
        v-if="store.lonely"
        class="pointer-events-auto rounded-xl bg-surface-raised shadow-float edge-faint"
        data-testid="karte.empty"
      >
        <UiEmptyState
          screen="karte.alone"
          compact
          :title="filtered ? copy.empty.filteredTitle(filteredLabel) : copy.empty.title"
          :text="filtered ? copy.empty.filteredText : copy.empty.text"
          class="px-md pt-lg"
        />
      </div>

      <MapAttribution class="pointer-events-auto" />
    </div>
  </div>
</template>

<style scoped>
/* The chips float under the notch, with nothing painted under the row. */
.map-band {
  padding-top: var(--safe-area-top);
}

/* Just above the floating tab bar (where the UI layer floats it, its capsule high). */
.map-bottom {
  bottom: calc(var(--float-bottom) + var(--size-tab-bar) + var(--spacing-sm));
  padding-left: calc(var(--safe-area-left) + var(--spacing-screen));
  padding-right: calc(var(--safe-area-right) + var(--spacing-screen));
}

/* The locate button's glass ring floats over the map: the float shadow on its circle. */
.locate :deep(.round) {
  box-shadow: var(--shadow-float), inset 0 0 0 var(--stroke-hairline) var(--color-hairline-strong);
}
</style>
