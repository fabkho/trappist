<script setup lang="ts">
import Icon from '~/components/proto/Icon.vue'
import { weekends } from '~/components/proto/data'
import Chip from '../../kit/Chip.vue'
import TabBar from '../../kit/TabBar.vue'
import MapCanvas from './MapCanvas.vue'
import MapMarkers from './MapMarkers.vue'

/**
 * The map tab (SPEC.md §4.3). Filter chips float at the top, the tab bar at the
 * bottom; between them nothing but the map and the faces on it.
 */
const filters = ['Alle', ...weekends]
</script>

<template>
  <div class="relative h-full overflow-hidden bg-surface">
    <MapCanvas />
    <MapMarkers />

    <!-- Filter: Alle oder ein Wochenende. -->
    <div class="absolute inset-x-0 top-0 z-10 pt-[58px]">
      <div class="flex gap-sm overflow-x-auto px-[20px] pb-sm [scrollbar-width:none]">
        <Chip v-for="filter in filters" :key="filter" floating :selected="filter === 'Alle'">{{
          filter
        }}</Chip>
      </div>
    </div>

    <button
      type="button"
      class="absolute right-md bottom-[104px] z-10 flex size-11 items-center justify-center rounded-pill bg-surface-lowest text-ink-muted shadow-chrome"
      aria-label="Auf meinen Ort zentrieren"
    >
      <Icon name="locate" :size="22" />
    </button>

    <TabBar active="karte" unread />
  </div>
</template>
