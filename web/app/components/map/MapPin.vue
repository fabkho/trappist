<script setup lang="ts">
import type { Map as MapLibreMap, Marker } from 'maplibre-gl'
import { map as copy } from '~/copy/map'
import type { MapMember } from '~/data/members'
import type { LngLat } from './geo'
import { DROP_OFFSET } from './drop'
import type { MapMotion } from './motion'

/**
 * One marker on the map (docs/DESIGN.md): a member's face, 40 with a 2 px
 * `surfaceRaised` ring, her own in the `accent`, or a cluster — a 44 disc on
 * `surfaceRaised` with the hairline edge and `shadow-raised`, the count in mono
 * figures; with her accent ring inside when her own face is one of its members
 * (`data-me`). A MapLibre Marker holds the element and moves it with the camera;
 * Vue draws what is in it through a Teleport, so the face is the app's
 * `MemberAvatar` (solid: opaque where faces overlap).
 */
const props = defineProps<{
  map: MapLibreMap
  markerClass: typeof Marker
  lngLat: LngLat
  /** A single member; a cluster passes `members` instead. */
  member?: MapMember
  /** The city *this* pin stands for: her Wohnort or her second place (a member with two places has two pins). */
  city?: string
  members?: MapMember[]
  motion: MapMotion
  /** Drop on arrival after this many ms; `null`/absent: just there. */
  delay?: number | null
  /** MOTION.md "Breathe": her own face while she is alone on the map. */
  breathe?: boolean
}>()

const emit = defineEmits<{ tap: [] }>()

const el = document.createElement('div')
const marker = new props.markerClass({ element: el, anchor: 'center' }).setLngLat(props.lngLat)
// Her own face stays on top of anything it overlaps; clusters above single faces.
el.style.zIndex = props.member?.isMe || props.members?.some((m) => m.isMe) ? '2' : props.members ? '1' : '0'
marker.addTo(props.map)

watch(
  () => props.lngLat,
  (lngLat) => marker.setLngLat(lngLat),
)

const body = ref<HTMLElement | null>(null)

onMounted(() => {
  if (props.delay == null || !body.value) return
  const { reduced, spring, standard, standardEasing } = props.motion
  // Reduce Motion: a crossfade, without the fall, the spring and the stagger.
  if (reduced) {
    body.value.animate([{ opacity: 0 }, { opacity: 1 }], { duration: standard, easing: standardEasing, fill: 'backwards' })
    return
  }
  body.value.animate(
    [
      { opacity: 0, transform: `translateY(-${DROP_OFFSET}px)` },
      { opacity: 1, transform: 'translateY(0)' },
    ],
    { duration: spring.duration, delay: props.delay, easing: spring.easing, fill: 'backwards' },
  )
})

onBeforeUnmount(() => marker.remove())

/**
 * docs/MOTION.md, Exceptions, "Pop": a tapped face swells to 1.08 on the
 * `standard` curve and settles back on the avatar spring, overshooting a little.
 */
function tap() {
  if (body.value && !props.motion.reduced) {
    const { spring, standard, standardEasing } = props.motion
    const total = standard + spring.duration
    body.value.animate(
      [
        { transform: 'scale(1)', easing: standardEasing },
        { transform: 'scale(1.08)', offset: standard / total, easing: spring.easing },
        { transform: 'scale(1)' },
      ],
      { duration: total },
    )
  }
  emit('tap')
}

/** A cluster she is part of: her own face is folded into it (`cluster.ts`), so the disc carries her accent ring. */
const hasMe = computed(() => !props.member && (props.members ?? []).some((m) => m.isMe))

/** The city this pin stands for: the place the map put it at (a second pin names the second city). */
const place = computed(() => props.city ?? props.member?.city ?? '')

const label = computed(() =>
  props.member
    ? props.member.isHost
      ? copy.marker.hostLabel(props.member.name, place.value)
      : copy.marker.label(props.member.name, place.value)
    : copy.marker.cluster((props.members ?? []).map((m) => m.name)),
)
/** What the tap does, where it is not just "open her profile". */
const hint = computed(() =>
  props.member ? (props.member.isMe ? copy.marker.me : null) : hasMe.value ? copy.marker.clusterHintMe : copy.marker.clusterHint,
)
const hintId = useId()
</script>

<template>
  <Teleport :to="el">
    <button
      type="button"
      class="flex size-(--size-touch) items-center justify-center rounded-pill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      :aria-describedby="hint ? hintId : undefined"
      :data-testid="member ? (member.isMe ? 'karte.markerMe' : 'karte.marker') : 'karte.cluster'"
      :data-member-id="member?.id"
      :data-count="members?.length"
      :data-me="hasMe ? '' : undefined"
      @click="tap"
    >
      <span ref="body" class="block" :class="breathe ? 'pin-breathe' : ''">
        <span
          v-if="member"
          class="block rounded-pill ring-2"
          :class="member.isMe ? 'ring-accent ring-offset-2 ring-offset-surface-raised' : 'ring-surface-raised'"
          aria-hidden="true"
        >
          <MemberAvatar :member-id="member.id" :name="member.name" :photo="member.avatarUrl" size="md" solid />
        </span>
        <span
          v-else
          class="edge figures flex size-(--size-touch) items-center justify-center rounded-pill bg-surface-raised text-callout font-medium text-ink shadow-raised"
          :class="hasMe ? 'ring-2 ring-inset ring-accent' : ''"
          aria-hidden="true"
        >
          {{ members?.length }}
        </span>
      </span>
      <!-- The name is the content, not an `aria-label`: the face's initials and the cluster's count are visible text,
           and a label that does not contain them fails WCAG 2.5.3 (Label in Name). The hint is a description
           only, so it stays out of the name. -->
      <span class="sr-only">{{ label }}</span>
      <span v-if="hint" :id="hintId" hidden>{{ hint }}</span>
    </button>
  </Teleport>
</template>

<style scoped>
/* docs/MOTION.md, Exceptions, "Breathe": the one loop besides the loading wave, her face
   while she is alone on the map, on the `wave` curve. Reduce Motion: it stands still. */
.pin-breathe {
  animation: breathe var(--expressive-breathe) var(--ease-wave) infinite;
}
@keyframes breathe {
  50% {
    transform: scale(1.03);
  }
}
@media (prefers-reduced-motion: reduce) {
  .pin-breathe {
    animation: none;
  }
}
</style>
