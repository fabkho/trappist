<script setup lang="ts">
import { map as copy } from '~/copy/map'

/**
 * Where the map comes from, as OpenFreeMap and the OpenStreetMap licence ask:
 * always visible, small and quiet, in the corner above the tab bar, on its own
 * bit of paper so the map's names do not run through it. Each link reaches out
 * past its small type to a full touch height.
 */
const links = [
  { href: 'https://openfreemap.org', label: copy.attribution.openFreeMap },
  { href: 'https://www.openmaptiles.org/', label: copy.attribution.openMapTiles },
  { href: 'https://www.openstreetmap.org/copyright', label: copy.attribution.osm },
]
</script>

<template>
  <nav :aria-label="copy.attribution.label" class="flex flex-wrap gap-x-sm self-start rounded-pill bg-surface px-sm text-overline text-ink-muted" data-testid="karte.attribution">
    <a
      v-for="link in links"
      :key="link.href"
      :href="link.href"
      target="_blank"
      rel="noopener"
      class="relative inline-flex items-center py-xs before:absolute before:inset-x-0 before:-inset-y-rule before:content-[''] focus-visible:outline-2 focus-visible:outline-accent"
    >
      {{ link.label }}
    </a>
  </nav>
</template>
