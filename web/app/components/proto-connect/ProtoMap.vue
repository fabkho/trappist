<script setup lang="ts">
// The map behind the sheet, drawn rather than loaded: land `surface`, water
// `mapWater`, a border in `outline`, city labels in `inkMuted`, and faces as
// the only markers (docs/DESIGN.md §8). Static, no tiles, no network.
const MARKERS = [
  { id: 'm-ilka', name: 'Ilka Roth', x: 64, y: 196 },
  { id: 'm-sanne', name: 'Sanne Vogt', x: 266, y: 150 },
  { id: 'm-pia', name: 'Pia Lenz', x: 318, y: 262 },
  { id: 'm-johanna', name: 'Johanna Weiß', x: 178, y: 300 },
  { id: 'm-mara', name: 'Mara Kühn', x: 96, y: 352 },
  { id: 'm-ruth', name: 'Ruth Adler', x: 232, y: 388 },
]
</script>

<template>
  <div class="absolute inset-0 bg-surface" aria-hidden="true">
    <svg class="absolute inset-0" width="393" height="852" viewBox="0 0 393 852" fill="none">
      <!-- A lake, a river through it, a second lake further south. -->
      <path
        d="M-10 118c40-18 92-10 118 14 22 20 16 52-14 64-36 14-76 4-104-14Z"
        class="fill-map-water"
      />
      <path
        d="M-10 160c60 6 120 40 170 86s92 64 150 70 84 30 90 60"
        class="stroke-map-water"
        stroke-width="9"
        stroke-linecap="round"
      />
      <path
        d="M286 470c34-22 92-20 112 6v84c-36 18-92 16-118-12-20-22-18-58 6-78Z"
        class="fill-map-water"
      />
      <!-- A state border, the one line on the map. -->
      <path
        d="M210 60c-10 40 6 70-8 108s-40 54-30 92 46 52 40 100-36 70-24 120"
        class="stroke-outline"
        stroke-width="0.5"
      />
      <g class="fill-ink-muted" font-size="12" font-family="var(--font-sans)">
        <text x="150" y="250">Leipzig</text>
        <text x="40" y="250">Halle</text>
        <text x="282" y="330">Dresden</text>
        <text x="236" y="122">Berlin</text>
      </g>
    </svg>
    <span
      v-for="marker in MARKERS"
      :key="marker.id"
      class="absolute -translate-x-1/2 -translate-y-1/2"
      :style="{ left: `${marker.x}px`, top: `${marker.y}px` }"
    >
      <AppAvatar :member-id="marker.id" :name="marker.name" size="md" ring="surface" />
    </span>
  </div>
</template>
