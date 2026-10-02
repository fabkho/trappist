<script setup lang="ts">
import { map as copy } from '~/copy/map'
import type { MapMember } from '~/data/members'
import { useMapStore, type Camera } from '~/stores/map'
import { useProfileStore } from '~/stores/profile'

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
const canvas = ref<{ locate: () => void; centre: () => void } | null>(null)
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
function measure() {
  const top = band.value?.getBoundingClientRect().bottom ?? 0
  const floor = bottom.value ? window.innerHeight - bottom.value.getBoundingClientRect().top : 0
  if (top !== insets.value.top || floor !== insets.value.bottom) insets.value = { top, bottom: floor }
}

// The canvas waits until the store is hers (`open` forgets another member's
// faces first), so nobody else's map ever flashes up.
const opened = ref(false)

let observer: ResizeObserver | undefined
onMounted(async () => {
  measure()
  observer = new ResizeObserver(measure)
  if (band.value) observer.observe(band.value)
  if (bottom.value) observer.observe(bottom.value)
  window.addEventListener('resize', measure)
  window.addEventListener('online', retry)
  const id = profile.profile?.id
  if (id) {
    const pending = store.open(id)
    opened.value = true
    await pending
  }
})

onBeforeUnmount(() => {
  observer?.disconnect()
  window.removeEventListener('resize', measure)
  window.removeEventListener('online', retry)
})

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
      <MapFilter :weekends="store.chips" :selected="store.weekendId" @select="store.select" />
    </div>

    <div class="map-below-band pointer-events-none absolute inset-x-0 z-10 px-screen" :style="{ top: `${insets.top}px` }">
      <div
        v-if="store.error || broken"
        class="pointer-events-auto mt-sm flex items-center gap-sm rounded-md bg-error-soft py-xs pr-xs pl-md shadow-chrome"
        role="alert"
        data-testid="karte.error"
      >
        <p class="flex-1 text-caption text-ink">{{ broken ? copy.broken[broken] : store.error }}</p>
        <button
          v-if="!unavailable"
          type="button"
          class="min-h-(--size-touch) shrink-0 rounded-pill px-sm text-label font-medium text-accent focus-visible:outline-2 focus-visible:outline-accent"
          data-testid="karte.retry"
          @click="retry"
        >
          {{ copy.error.retry }}
        </button>
      </div>
    </div>

    <div ref="bottom" class="map-bottom pointer-events-none absolute inset-x-0 z-10 flex flex-col gap-sm">
      <button
        v-if="store.me && !broken"
        type="button"
        class="pointer-events-auto flex size-(--size-touch) items-center justify-center self-end rounded-pill bg-surface-lowest text-ink-muted shadow-chrome focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        :aria-label="copy.locate"
        data-testid="karte.locate"
        @click="canvas?.locate()"
      >
        <svg
          class="size-(--spacing-lg)"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="4" />
          <path d="M12 3v2.4M12 18.6V21M21 12h-2.4M5.4 12H3" />
        </svg>
      </button>

      <div
        v-if="store.lonely"
        class="pointer-events-auto rounded-xl bg-surface-lowest shadow-card"
        data-testid="karte.empty"
      >
        <ShellEmptyState
          icon="map"
          :title="filtered ? copy.empty.filteredTitle : copy.empty.title"
          :text="filtered ? copy.empty.filteredText : copy.empty.text"
        />
      </div>

      <MapAttribution class="pointer-events-auto" />
    </div>
  </div>
</template>

<style scoped>
/* The chips float under the notch; the row itself brings the room for their shadow. */
.map-band {
  padding-top: env(safe-area-inset-top);
}

/* Just above the floating tab bar (`md` over the home indicator, a row high). */
.map-bottom {
  bottom: calc(env(safe-area-inset-bottom) + var(--spacing-md) + var(--size-row-min));
  padding-left: calc(env(safe-area-inset-left) + var(--spacing-screen));
  padding-right: calc(env(safe-area-inset-right) + var(--spacing-screen));
}
</style>
