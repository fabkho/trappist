<script setup lang="ts">
import { cities, fitTransform, labelledCities, lakes, landPath, riverPaths, sx, sy } from '~/components/proto-b/geo'

/**
 * No map layer in a prototype: Germany is drawn from the shared geometry of
 * `proto-b/geo.ts`, tuned to docs/DESIGN.md §6 — land in `surface`, water in
 * `mapWater`, the border as an `outline` hairline, place names in `inkMuted`,
 * no roads and no POIs. The markers sit above it in HTML.
 */
const skip = new Set(['Stuttgart', 'Augsburg'])
const cityIndex = new Map(cities.map((city) => [city.name, city]))
const labels = labelledCities
  .filter((label) => !skip.has(label.name))
  .map((label) => {
    const city = cityIndex.get(label.name)!
    return { ...label, x: sx(city.x), y: sy(city.y) }
  })

const anchorOf = (side: string) => (side === 'left' ? 'end' : side === 'right' ? 'start' : 'middle')
const dxOf = (side: string) => (side === 'left' ? -7 : side === 'right' ? 7 : 0)
const dyOf = (side: string) => (side === 'top' ? -7 : side === 'bottom' ? 13 : 4)
</script>

<template>
  <svg
    class="absolute inset-0 h-full w-full"
    viewBox="0 0 393 852"
    preserveAspectRatio="xMidYMid slice"
    aria-hidden="true"
  >
    <rect width="393" height="852" class="fill-map-water" />

    <g :transform="fitTransform">
      <path :d="landPath" class="fill-surface" />

      <g fill="none" class="stroke-map-water" stroke-width="5" stroke-linecap="round">
        <path :d="riverPaths.rhein" />
        <path :d="riverPaths.elbe" />
        <path :d="riverPaths.donau" />
        <path :d="riverPaths.main" stroke-width="4" />
        <path :d="riverPaths.weser" stroke-width="4" />
      </g>

      <g class="fill-map-water">
        <ellipse
          v-for="lake in lakes"
          :key="lake.name"
          :cx="lake.cx"
          :cy="lake.cy"
          :rx="lake.rx"
          :ry="lake.ry"
          :transform="`rotate(${lake.rot} ${lake.cx} ${lake.cy})`"
        />
      </g>

      <path :d="landPath" fill="none" class="stroke-outline" stroke-width="1.8" stroke-opacity="0.8" />
    </g>

    <g class="fill-ink-muted font-sans" font-size="10" font-weight="500">
      <text
        v-for="label in labels"
        :key="label.name"
        :x="label.x + dxOf(label.side)"
        :y="label.y + dyOf(label.side)"
        :text-anchor="anchorOf(label.side)"
      >
        {{ label.name }}
      </text>
    </g>
    <g class="fill-outline">
      <circle v-for="label in labels" :key="`dot-${label.name}`" :cx="label.x" :cy="label.y" r="1.8" />
    </g>
  </svg>
</template>
