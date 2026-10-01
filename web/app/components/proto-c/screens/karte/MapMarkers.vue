<script setup lang="ts">
import { fallbackFills, memberPoints, mePoint } from '~/components/proto-b/shared'
import { me } from '../../data'
import Avatar from '../../kit/Avatar.vue'

/**
 * docs/DESIGN.md §6: markers are avatars and nothing else — 40 px with a 2 pt
 * surface ring, your own with the extra accent ring, overlapping ones folded
 * into a cluster that carries the count. Each marker brings its own place name,
 * so a label can never land on a face.
 */
const cluster = { x: 145, y: 594, count: 5, place: 'Stuttgart' }

/** The pin is jittered anyway (SPEC.md §4.2), so Bremen moves off Hamburg's label. */
const nudge: Record<string, { x: number; y: number }> = { henrike: { x: -16, y: -6 } }
const points = memberPoints.map((point) => ({
  ...point,
  x: point.x + (nudge[point.member.id]?.x ?? 0),
  y: point.y + (nudge[point.member.id]?.y ?? 0),
}))

/**
 * `kit/Avatar.vue` paints its initials fallback with `var(--color-avatar1…6)`,
 * and Tailwind drops those variables because no utility class uses them — the
 * two members without a photo would sit on a blank circle. Putting the values
 * back on this subtree is the smallest fix that does not touch the kit.
 */
const avatarVars = Object.fromEntries(fallbackFills.map((fill, index) => [`--color-avatar${index + 1}`, fill]))
</script>

<template>
  <div class="pointer-events-none absolute inset-0" :style="avatarVars">
    <span
      v-for="point in points"
      :key="point.member.id"
      class="absolute -translate-x-1/2 -translate-y-1/2"
      :style="{ left: `${point.x}px`, top: `${point.y}px` }"
    >
      <span class="block drop-shadow-[0_4px_10px_rgba(28,26,24,0.18)]">
        <Avatar :member="point.member" :size="40" ring="surface" />
      </span>
      <span
        class="absolute top-[calc(100%+5px)] left-1/2 -translate-x-1/2 text-caption font-medium whitespace-nowrap text-ink-muted"
        >{{ point.member.city }}</span
      >
    </span>

    <!-- Cluster: gleiche Kreisform, Anzahl statt Gesicht. -->
    <span
      class="absolute -translate-x-1/2 -translate-y-1/2"
      :style="{ left: `${cluster.x}px`, top: `${cluster.y}px` }"
    >
      <span
        class="flex size-[44px] items-center justify-center rounded-pill bg-accent-soft text-body font-semibold tabular-nums text-on-accent-soft drop-shadow-[0_4px_10px_rgba(28,26,24,0.18)]"
        :style="{ boxShadow: '0 0 0 2px var(--color-surface-lowest)' }"
        >{{ cluster.count }}</span
      >
      <span
        class="absolute top-[calc(100%+5px)] left-1/2 -translate-x-1/2 text-caption font-medium whitespace-nowrap text-ink-muted"
        >{{ cluster.place }}</span
      >
    </span>

    <span
      class="absolute -translate-x-1/2 -translate-y-1/2"
      :style="{ left: `${mePoint.x}px`, top: `${mePoint.y}px` }"
    >
      <span class="block drop-shadow-[0_4px_10px_rgba(28,26,24,0.18)]">
        <Avatar :member="me" :size="40" ring="accent" />
      </span>
      <span
        class="absolute top-[calc(100%+7px)] left-1/2 -translate-x-1/2 text-caption font-semibold whitespace-nowrap text-accent"
        >Du</span
      >
    </span>
  </div>
</template>
