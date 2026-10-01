<script setup lang="ts">
import { cities, fitTransform, labelledCities, lakes, landPath, riverPaths, sx, sy } from '../geo'

/**
 * Die Karte als Druckgrafik: Papier, eine weiße Landfläche mit Haarlinie, ein
 * leichter Druckversatz dahinter, Flüsse als Linien, Orte als Kreuzchen mit
 * kursiver Schrift. Keine Farbe außer dem Papier.
 */
const uid = 'mgc'
const cityIndex = new Map(cities.map((c) => [c.name, c]))
// Kiel liegt unter der Rubrikenleiste, bleibt also ohne Beschriftung.
const labels = labelledCities
  .filter((l) => l.name !== 'Kiel')
  .map((l) => {
    const c = cityIndex.get(l.name)!
    return { ...l, x: sx(c.x), y: sy(c.y) }
  })

const anchorOf = (side: string) => (side === 'left' ? 'end' : side === 'right' ? 'start' : 'middle')
const dxOf = (side: string) => (side === 'left' ? -8 : side === 'right' ? 8 : 0)
const dyOf = (side: string) => (side === 'top' ? -8 : side === 'bottom' ? 14 : 4)
</script>

<template>
  <svg class="mg-canvas" viewBox="0 0 393 852" aria-hidden="true">
    <defs>
      <!-- Satzspiegel-Raster: kaum sichtbar, gibt der Fläche Ordnung. -->
      <pattern :id="`${uid}-grid`" width="24" height="24" patternUnits="userSpaceOnUse">
        <path d="M24 0H0V24" fill="none" stroke="#1A1613" stroke-opacity="0.045" stroke-width="0.5" />
      </pattern>
    </defs>

    <rect width="393" height="852" fill="#E9E1D2" />
    <rect width="393" height="852" :fill="`url(#${uid}-grid)`" />

    <!-- Druckversatz: dieselbe Platte, leicht verschoben, sehr blass. -->
    <g :transform="`translate(2.5 3.5) ${fitTransform}`">
      <path :d="landPath" fill="#1A1613" fill-opacity="0.07" />
    </g>

    <g :transform="fitTransform">
      <path
        :d="landPath"
        fill="#FDFBF6"
        stroke="#1A1613"
        stroke-opacity="0.42"
        stroke-width="1"
        vector-effect="non-scaling-stroke"
      />

      <g
        fill="none"
        stroke="#1A1613"
        stroke-opacity="0.17"
        stroke-width="1"
        stroke-linecap="round"
        vector-effect="non-scaling-stroke"
      >
        <path :d="riverPaths.rhein" vector-effect="non-scaling-stroke" />
        <path :d="riverPaths.elbe" vector-effect="non-scaling-stroke" />
        <path :d="riverPaths.donau" vector-effect="non-scaling-stroke" />
        <path :d="riverPaths.main" vector-effect="non-scaling-stroke" />
        <path :d="riverPaths.weser" vector-effect="non-scaling-stroke" />
      </g>

      <g fill="#1A1613" fill-opacity="0.1">
        <ellipse
          v-for="l in lakes"
          :key="l.name"
          :cx="l.cx"
          :cy="l.cy"
          :rx="l.rx"
          :ry="l.ry"
          :transform="`rotate(${l.rot} ${l.cx} ${l.cy})`"
        />
      </g>
    </g>

    <!-- Orte: Kreuzchen und kursive Schrift, wie im Register einer Beilage. -->
    <g>
      <g stroke="#1A1613" stroke-opacity="0.45" stroke-width="1" stroke-linecap="round">
        <template v-for="l in labels" :key="`c-${l.name}`">
          <path :d="`M${l.x - 3} ${l.y}h6`" />
          <path :d="`M${l.x} ${l.y - 3}v6`" />
        </template>
      </g>
      <text
        v-for="l in labels"
        :key="l.name"
        :x="l.x + dxOf(l.side)"
        :y="l.y + dyOf(l.side)"
        :text-anchor="anchorOf(l.side)"
        font-family="Instrument Serif, Georgia, serif"
        font-style="italic"
        font-size="13.5"
        fill="#5C544B"
      >
        {{ l.name }}
      </text>
    </g>

    <g font-family="Jost, system-ui, sans-serif" font-size="9" font-weight="500" letter-spacing="0.32em" fill="#8A8077">
      <text x="30" y="243">NORDSEE</text>
      <text x="356" y="186" text-anchor="end">OSTSEE</text>
    </g>
  </svg>
</template>

<style scoped>
.mg-canvas {
  position: absolute;
  inset: 0;
  height: 100%;
  width: 100%;
  display: block;
}
</style>
