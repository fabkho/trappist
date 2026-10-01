<script setup lang="ts">
import { fitTransform, labelledCities, lakes, landPath, riverPaths, sx, sy, cities } from '../geo'

/** Die Karte selbst: Land, Wasser, Flüsse, Orte. Reines SVG, keine Kacheln. */
const uid = 'glc'
const cityIndex = new Map(cities.map((c) => [c.name, c]))
const labels = labelledCities
  .map((l) => {
    const c = cityIndex.get(l.name)!
    return { ...l, x: sx(c.x), y: sy(c.y) }
  })
  .filter(Boolean)

const anchorOf = (side: string) => (side === 'left' ? 'end' : side === 'right' ? 'start' : 'middle')
const dxOf = (side: string) => (side === 'left' ? -9 : side === 'right' ? 9 : 0)
const dyOf = (side: string) => (side === 'top' ? -9 : side === 'bottom' ? 15 : 4)
</script>

<template>
  <svg class="gl-canvas" viewBox="0 0 393 852" aria-hidden="true">
    <defs>
      <linearGradient :id="`${uid}-water`" x1="0" y1="0" x2="0.4" y2="1">
        <stop offset="0" stop-color="#AECCE2" />
        <stop offset="0.45" stop-color="#C2D8E4" />
        <stop offset="1" stop-color="#CFDFE0" />
      </linearGradient>
      <linearGradient :id="`${uid}-land`" x1="0.15" y1="0" x2="0.85" y2="1">
        <stop offset="0" stop-color="#FFFDF7" />
        <stop offset="0.45" stop-color="#F8F1E2" />
        <stop offset="1" stop-color="#EADFCB" />
      </linearGradient>
      <clipPath :id="`${uid}-clip`"><path :d="landPath" /></clipPath>
      <filter :id="`${uid}-soft`" x="-20%" y="-20%" width="140%" height="140%">
        <feGaussianBlur stdDeviation="6" />
      </filter>
      <radialGradient :id="`${uid}-glow`" cx="0.26" cy="0.16" r="0.9">
        <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.85" />
        <stop offset="0.55" stop-color="#FFFFFF" stop-opacity="0.1" />
        <stop offset="1" stop-color="#9FB6C4" stop-opacity="0.22" />
      </radialGradient>
      <filter :id="`${uid}-lift`" x="-25%" y="-25%" width="150%" height="150%">
        <feDropShadow dx="0" dy="7" stdDeviation="11" flood-color="#2A3B4A" flood-opacity="0.16" />
      </filter>
    </defs>

    <rect width="393" height="852" :fill="`url(#${uid}-water)`" />

    <!-- Wellenlinien im Wasser, sehr leise -->
    <g stroke="#FFFFFF" stroke-opacity="0.4" fill="none" stroke-width="1">
      <path d="M-20 108c70 16 130-12 206 2 70 13 120 36 227 20" />
      <path d="M-20 152c82 14 128-14 208 0 74 13 118 34 225 18" />
      <path d="M-20 742c90 12 140-16 214-2 68 13 112 30 219 14" />
      <path d="M-20 786c86 10 142-16 216-2 66 12 110 28 217 12" />
    </g>

    <g :transform="fitTransform">
      <path :d="landPath" :fill="`url(#${uid}-land)`" :filter="`url(#${uid}-lift)`" />
      <!-- Innenschatten an der Küste: das Land wirkt angehoben. -->
      <g :clip-path="`url(#${uid}-clip)`">
        <path
          :d="landPath"
          fill="none"
          stroke="#6F6047"
          stroke-width="16"
          stroke-opacity="0.22"
          :filter="`url(#${uid}-soft)`"
        />
      </g>
      <path :d="landPath" fill="none" stroke="#FFFFFF" stroke-width="3" stroke-opacity="0.9" />
      <path :d="landPath" fill="none" stroke="#93A7B4" stroke-width="1.3" stroke-opacity="0.6" />

      <g fill="none" stroke="#A8C9DE" stroke-width="3.4" stroke-linecap="round" stroke-opacity="0.85">
        <path :d="riverPaths.rhein" />
        <path :d="riverPaths.elbe" />
        <path :d="riverPaths.donau" />
        <path :d="riverPaths.main" stroke-width="2.6" />
        <path :d="riverPaths.weser" stroke-width="2.6" />
      </g>

      <g fill="#A8C9DE" fill-opacity="0.9">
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

    <!-- Lichtstimmung über allem -->
    <rect width="393" height="852" :fill="`url(#${uid}-glow)`" style="mix-blend-mode: soft-light" />

    <g font-family="DM Sans, system-ui, sans-serif">
      <text
        v-for="l in labels"
        :key="l.name"
        :x="l.x + dxOf(l.side)"
        :y="l.y + dyOf(l.side)"
        :text-anchor="anchorOf(l.side)"
        font-size="11"
        font-weight="500"
        fill="#5D6B78"
        letter-spacing="0.02em"
      >
        {{ l.name }}
      </text>
      <circle v-for="l in labels" :key="`d-${l.name}`" :cx="l.x" :cy="l.y" r="2.2" fill="#8C9AA6" />

      <text x="38" y="234" font-size="11.5" font-weight="500" fill="#5E7E92" letter-spacing="0.2em">NORDSEE</text>
      <text x="330" y="180" text-anchor="end" font-size="11.5" font-weight="500" fill="#5E7E92" letter-spacing="0.2em">
        OSTSEE
      </text>
    </g>
  </svg>
</template>

<style scoped>
.gl-canvas {
  position: absolute;
  inset: 0;
  height: 100%;
  width: 100%;
  display: block;
}
</style>
