<script setup lang="ts">
import { cities, fitTransform, labelledCities, lakes, landPath, riverPaths, sx, sy } from '../geo'

/** Die Karte als Widget-Grafik: weiches Wasser, helle Landfläche, runde Linien. */
const uid = 'bnc'
const cityIndex = new Map(cities.map((c) => [c.name, c]))
const labels = labelledCities
  .filter((l) => !['Kiel', 'Saarbrücken', 'Münster'].includes(l.name))
  .map((l) => {
    const c = cityIndex.get(l.name)!
    return { ...l, x: sx(c.x), y: sy(c.y) }
  })

const anchorOf = (side: string) => (side === 'left' ? 'end' : side === 'right' ? 'start' : 'middle')
const dxOf = (side: string) => (side === 'left' ? -8 : side === 'right' ? 8 : 0)
const dyOf = (side: string) => (side === 'top' ? -8 : side === 'bottom' ? 14 : 4)
</script>

<template>
  <svg class="bn-canvas" viewBox="0 0 393 852" aria-hidden="true">
    <defs>
      <linearGradient :id="`${uid}-water`" x1="0" y1="0" x2="0.3" y2="1">
        <stop offset="0" stop-color="#DCE8EC" />
        <stop offset="1" stop-color="#E4EBE7" />
      </linearGradient>
      <linearGradient :id="`${uid}-land`" x1="0.2" y1="0" x2="0.8" y2="1">
        <stop offset="0" stop-color="#FDFCF9" />
        <stop offset="1" stop-color="#F5F2EA" />
      </linearGradient>
      <filter :id="`${uid}-lift`" x="-25%" y="-25%" width="150%" height="150%">
        <feDropShadow dx="0" dy="6" stdDeviation="9" flood-color="#3C4A4F" flood-opacity="0.13" />
      </filter>
    </defs>

    <rect width="393" height="852" :fill="`url(#${uid}-water)`" />

    <g :transform="fitTransform">
      <path :d="landPath" :fill="`url(#${uid}-land)`" :filter="`url(#${uid}-lift)`" />

      <g fill="none" stroke="#C4DAE0" stroke-width="4" stroke-linecap="round">
        <path :d="riverPaths.rhein" />
        <path :d="riverPaths.elbe" />
        <path :d="riverPaths.donau" />
        <path :d="riverPaths.main" stroke-width="3" />
        <path :d="riverPaths.weser" stroke-width="3" />
      </g>

      <g fill="#C4DAE0">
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

    <g font-family="Poppins, system-ui, sans-serif" font-size="9.5" font-weight="500" fill="#8E938F">
      <text
        v-for="l in labels"
        :key="l.name"
        :x="l.x + dxOf(l.side)"
        :y="l.y + dyOf(l.side)"
        :text-anchor="anchorOf(l.side)"
      >
        {{ l.name }}
      </text>
      <circle v-for="l in labels" :key="`d-${l.name}`" :cx="l.x" :cy="l.y" r="2" fill="#B9BDB7" />
    </g>
  </svg>
</template>

<style scoped>
.bn-canvas {
  position: absolute;
  inset: 0;
  height: 100%;
  width: 100%;
  display: block;
}
</style>
