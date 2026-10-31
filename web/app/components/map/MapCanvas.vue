<script setup lang="ts">
import 'maplibre-gl/dist/maplibre-gl.css'
import type { Map as MapLibreMap, Marker } from 'maplibre-gl'
import baseStyle from '~/assets/map/style.json'
// The very files the page's own Geist comes from (main.css), so the labels
// cost no second download. Through the path: the package only exports its CSS.
import geistRegular from '~~/node_modules/@fontsource/geist/files/geist-latin-400-normal.woff2?url'
import geistMedium from '~~/node_modules/@fontsource/geist/files/geist-latin-500-normal.woff2?url'
import type { MapMember } from '~/data/members'
import type { Camera } from '~/stores/map'
import { useThemeStore } from '~/stores/theme'
import { CLUSTER_RADIUS, clusterPoints, expansionZoom, type ClusterPoint } from './cluster'
import { dropDelays } from './drop'
import { clusterMembers, memberFaces, type Face } from './faces'
import { GERMANY, LOCATE_ZOOM, MAX_BOUNDS, MAX_ZOOM, MIN_ZOOM, REGION_ZOOM, type LngLat } from './geo'
import { nextInstance } from './instances'
import { edge, insetsPadding } from './insets'
import { readMotion, type MapMotion } from './motion'
import { addObstacles, setObstacles, setShelter, shelterGrid } from './obstacles'
import { readColors, themedPaint, themeStyle } from './style'

/**
 * The map itself (docs/DESIGN.md §8, #10, #11): MapLibre on OpenFreeMap's
 * tiles in our own style, bounded to Germany, and the members on it as faces.
 * Overlapping faces fold into clusters (`cluster.ts`) each time the camera
 * comes to rest; faces that were not on the map before arrive with Drop.
 * Under every face lies an invisible obstacle that keeps the place names off
 * it (`obstacles.ts`).
 */
const props = defineProps<{
  /** Who is on the map right now (the filter applied), herself included. */
  members: MapMember[]
  /** Where to start; Germany as a whole without one. */
  camera: Camera | null
  /** Space the chrome takes at the top and the bottom, which the camera keeps clear. */
  insets: { top: number; bottom: number }
  /** Drop the first faces in (the first visit this session), or just show them. */
  dropFirst: boolean
  /** She is alone on the map: her face breathes. */
  lonely: boolean
}>()

const emit = defineEmits<{
  open: [member: MapMember]
  camera: [camera: Camera]
  /** The style and the first tiles are there. */
  ready: []
  /** No map: the map code could not be loaded (`load`), or this browser cannot draw it (`webgl`). */
  failed: [reason: 'load' | 'webgl']
}>()

/** What is on the map: a face or a cluster, and when it drops in (`null`: it is just there). */
type Placement =
  | { key: string; kind: 'member'; lngLat: LngLat; member: MapMember; city: string }
  | { key: string; kind: 'cluster'; lngLat: LngLat; members: MapMember[]; points: ClusterPoint[] }
type Pin = Placement & { delay: number | null }

const container = ref<HTMLElement | null>(null)
const map = shallowRef<MapLibreMap | null>(null)
const markerClass = shallowRef<typeof Marker | null>(null)
const motion = shallowRef<MapMotion | null>(null)
/** The style is drawn: the canvas fades in and the faces come. */
const shown = ref(false)
const pins = shallowRef<Pin[]>([])

/** Keys on the map a moment ago; anything new drops in. */
let onMap = new Set<string>()
let animate = props.dropFirst

const MARGIN = 16

/** How tall the map is, for the padding's ceiling: the container's own, else the screen's. */
function height(): number {
  return container.value?.clientHeight || window.innerHeight || 0
}

/**
 * The chrome's room as MapLibre takes it (`insets.ts`): finite and never negative, whatever the page
 * measured. A bad value here does not stop at one call — the camera keeps it and throws every frame.
 */
function padding() {
  return insetsPadding(props.insets, height())
}

/** The faces for the current zoom: everyone folded where they overlap, her own face included. */
function refresh() {
  const m = map.value
  if (!m || !shown.value || !motion.value) return
  const zoom = m.getZoom()
  const all: Face[] = memberFaces(props.members)
  const byKey = new Map(all.map((face) => [face.key, face]))
  const radius = zoom >= MAX_ZOOM - 0.01 ? 0 : CLUSTER_RADIUS
  const groups = clusterPoints(
    all.map((face) => ({ id: face.key, lng: face.lngLat[0], lat: face.lngLat[1] })),
    zoom,
    radius,
  )

  const next: Placement[] = groups.map((g) => {
    const group = g.ids.map((key) => byKey.get(key)!)
    if (group.length === 1) {
      const face = group[0]!
      return { key: g.key, kind: 'member' as const, lngLat: g.lngLat, member: face.member, city: face.city }
    }
    // Both places of one member fold into the same cluster: she is one member, not two.
    const members = clusterMembers(group)
    return { key: g.key, kind: 'cluster' as const, lngLat: g.lngLat, members, points: group.map((face) => ({ id: face.key, lng: face.lngLat[0], lat: face.lngLat[1] })) }
  })

  const fresh = next.filter((pin) => !onMap.has(pin.key))
  const centre = m.project(m.getCenter())
  const delays = animate
    ? dropDelays(
        fresh.map((pin) => ({ key: pin.key, ...m.project(pin.lngLat) })),
        centre,
        motion.value.step,
      )
    : new Map<string, number | null>()
  pins.value = next.map((pin) => ({ ...pin, delay: delays.get(pin.key) ?? null }))
  onMap = new Set(next.map((pin) => pin.key))
  // The place names make way for the faces where they now are (`obstacles.ts`).
  setObstacles(m, next.map((pin) => pin.lngLat))
  // After the first faces, every face that turns up later drops in (filter, cluster).
  animate = true
}

/** Where the obstacles under the chip row go: the strip above the top inset, as map points now. */
function shelter(m: MapLibreMap): LngLat[] {
  const { clientWidth, clientHeight } = m.getContainer()
  // The same ceiling as the padding: no strip taller than the map, whatever the page measured.
  return shelterGrid(clientWidth, edge(props.insets.top, clientHeight || height())).map(({ x, y }) => {
    const p = m.unproject([x, y])
    return [p.lng, p.lat]
  })
}

/** The map moved under the chips: their obstacles back under them, once a frame at most. */
let shelterFrame = 0
function moveShelter() {
  if (shelterFrame) return
  shelterFrame = requestAnimationFrame(() => {
    shelterFrame = 0
    if (map.value) setShelter(map.value, shelter(map.value))
  })
}

function fly(center: LngLat, zoom: number) {
  map.value?.easeTo({
    center,
    zoom,
    duration: motion.value?.fly,
    easing: motion.value?.flyEasing,
    padding: padding(),
    // Our own Reduce Motion rule (shorter, never none) instead of MapLibre's.
    essential: true,
  })
}

function tap(pin: Pin) {
  const m = map.value
  if (!m) return
  if (pin.kind === 'member') {
    emit('open', pin.member)
    return
  }
  const zoom = expansionZoom(
    pin.points,
    m.getZoom(),
    MAX_ZOOM,
  )
  fly(pin.lngLat, zoom)
}

/** "Zu meinem Ort": her own face in the middle, at least at city level. */
function locate() {
  const own = props.members.find((member) => member.isMe)
  if (!own || !map.value) return
  fly([own.lng, own.lat], Math.max(map.value.getZoom(), LOCATE_ZOOM))
}

/**
 * Her face into the middle of what the empty state leaves open, at least at
 * region level: further out, the bounds would hold the camera back.
 */
function centre() {
  const own = props.members.find((member) => member.isMe)
  if (!own || !map.value) return
  fly([own.lng, own.lat], Math.max(map.value.getZoom(), REGION_ZOOM))
}

/** The container may have another size than the map last read (kept alive across tab switches). */
function resize() {
  map.value?.resize()
}

defineExpose({ locate, centre, resize })

onMounted(async () => {
  let maplibre: typeof import('maplibre-gl')
  let worker: { default: string }
  try {
    ;[maplibre, worker] = await Promise.all([
      import('maplibre-gl'),
      import('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'),
    ])
  } catch {
    // Offline before the map's code was ever cached, or a deploy replaced it.
    if (container.value) emit('failed', 'load')
    return
  }
  if (!container.value) return
  maplibre.setWorkerUrl(worker.default)
  markerClass.value = maplibre.Marker
  motion.value = readMotion(document.documentElement)

  let instance: MapLibreMap
  try {
    instance = new maplibre.Map({
      container: container.value,
      style: themeStyle(
        baseStyle,
        readColors(document.documentElement),
        { 'Geist Regular': geistRegular, 'Geist Medium': geistMedium },
      ),
      center: props.camera?.center ?? [10.45, 51.17],
      zoom: props.camera?.zoom ?? MIN_ZOOM,
      maxBounds: MAX_BOUNDS,
      minZoom: MIN_ZOOM,
      maxZoom: MAX_ZOOM,
      attributionControl: false,
      renderWorldCopies: false,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      // Our Reduce Motion rule applies (MOTION.md), not MapLibre's.
      reduceMotion: false,
    })
  } catch {
    emit('failed', 'webgl')
    return
  }
  // Which map this is, for the flows: a tab switch must not make a new one (`instances.ts`).
  container.value.dataset.mapInstance = String(nextInstance())
  instance.touchZoomRotate.disableRotation()
  instance.keyboard.disableRotation()
  // The chrome's room first, so every camera move after it centres in the open part.
  instance.setPadding(padding())
  if (props.camera) instance.jumpTo({ center: props.camera.center, zoom: props.camera.zoom })
  else instance.fitBounds(GERMANY, { padding: MARGIN, animate: false })
  map.value = instance

  // The faces wait for the land under them; offline, for a moment at most.
  let fallback: ReturnType<typeof setTimeout> | undefined
  const show = () => {
    if (shown.value) return
    clearTimeout(fallback)
    shown.value = true
    refresh()
    emit('ready')
  }
  // The obstacles that keep the place names off the faces, before the first faces are placed.
  instance.once('load', () => addObstacles(instance, pins.value.map((pin) => pin.lngLat), shelter(instance)))
  instance.on('move', moveShelter)
  instance.on('resize', moveShelter)
  instance.once('load', show)
  // For the flows (e2e/map.spec.ts), which look at the labels MapLibre placed. Dev builds only.
  if (import.meta.dev) (window as { __trappistMap?: MapLibreMap }).__trappistMap = instance
  fallback = setTimeout(show, 2000)

  instance.on('zoomend', refresh)
  instance.on('moveend', () => {
    const c = instance.getCenter()
    emit('camera', { center: [c.lng, c.lat], zoom: instance.getZoom() })
  })
})

watch(
  () => props.members,
  () => refresh(),
)

// The chrome changed (the empty state came or went): the open part of the map
// glides to its new place rather than jumping.
watch(
  () => props.insets,
  () => {
    map.value?.easeTo({ padding: padding(), duration: motion.value?.fly, easing: motion.value?.flyEasing, essential: true })
    moveShelter()
  },
)

// The theme changed under a map on screen (Papier ↔ Blau): its colours follow, read off the
// page again, and nothing else moves.
const theme = useThemeStore()
watch(
  () => theme.theme,
  () => {
    const instance = map.value
    if (!instance) return
    for (const { layer, property, value } of themedPaint(baseStyle, readColors(document.documentElement))) {
      if (instance.getLayer(layer)) instance.setPaintProperty(layer, property, value)
    }
  },
  { flush: 'post' },
)

onBeforeUnmount(() => {
  pins.value = []
  cancelAnimationFrame(shelterFrame)
  if (import.meta.dev) delete (window as { __trappistMap?: MapLibreMap }).__trappistMap
  map.value?.remove()
  map.value = null
})
</script>

<template>
  <div class="absolute inset-0 bg-surface">
    <div
      ref="container"
      class="size-full transition-opacity duration-(--duration-standard) ease-standard"
      :class="shown ? 'opacity-100' : 'opacity-0'"
      data-testid="karte.canvas"
    />
    <template v-if="map && markerClass && motion">
      <MapPin
        v-for="pin in pins"
        :key="pin.key"
        :map="map"
        :marker-class="markerClass"
        :lng-lat="pin.lngLat"
        :member="pin.kind === 'member' ? pin.member : undefined"
        :city="pin.kind === 'member' ? pin.city : undefined"
        :members="pin.kind === 'cluster' ? pin.members : undefined"
        :motion="motion"
        :delay="pin.delay"
        :breathe="lonely && pin.kind === 'member' && pin.member.isMe"
        @tap="tap(pin)"
      />
    </template>
  </div>
</template>
