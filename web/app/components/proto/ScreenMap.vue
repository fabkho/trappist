<script setup lang="ts">
import Avatar from './Avatar.vue'
import Chip from './Chip.vue'
import Icon from './Icon.vue'
import TabBar from './TabBar.vue'
import { byId, mapPins, mapPlaces, me, weekends } from './data'

// Kein Kartenlayer im Prototyp: Land, Wasser und Grenzen sind SVG, damit die
// Marker vor einer ruhigen, warmen Fläche beurteilt werden können (DESIGN.md §6).
defineProps<{ tabBar: string }>()

const filters = ['Alle', ...weekends.slice(0, 4)]
const pins = mapPins
</script>

<template>
  <div class="relative h-full overflow-hidden bg-surface">
    <!-- Kartenfläche -->
    <svg class="absolute inset-0 h-full w-full" viewBox="0 0 393 852" preserveAspectRatio="xMidYMid slice">
      <rect width="393" height="852" class="fill-surface" />

      <!-- Nord- und Ostsee -->
      <path
        d="M0 0h393v88c-38 20-66-4-104 6-42 11-62 34-108 28-40-5-56-26-96-20-30 4-56 22-85 16V0Z"
        class="fill-map-water"
      />
      <!-- Binnenseen -->
      <ellipse cx="302" cy="688" rx="48" ry="17" class="fill-map-water" />
      <ellipse cx="96" cy="447" rx="21" ry="9" class="fill-map-water" />
      <!-- Flusslauf -->
      <path
        d="M62 150c28 104 8 178 54 262 32 58 22 118 58 190"
        class="stroke-map-water"
        stroke-width="5"
        fill="none"
        stroke-linecap="round"
      />
      <!-- Weiche Landflächen, nur als Wertunterschied -->
      <path d="M212 470c54-26 118 6 128 62 10 54-46 96-104 80-56-16-78-116-24-142Z" class="fill-surface-low" />
      <path d="M58 596c46-34 112-12 118 44 6 50-54 84-104 62-46-20-54-82-14-106Z" class="fill-surface-low" />
      <path d="M248 148c40-18 88 6 92 48 4 40-36 70-78 60-42-10-54-90-14-108Z" class="fill-surface-low" />
      <!-- Grenzen, 0.5 pt -->
      <g class="stroke-outline" stroke-width="1" fill="none" stroke-opacity="0.55">
        <path d="M0 232c64 18 108-14 166 2 56 16 92 48 150 36 32-6 56-24 77-22" />
        <path d="M0 520c58-6 96 24 152 18 60-6 96-44 158-34 34 6 60 26 83 24" />
        <path d="M186 0c-10 86 22 140 10 224-10 72-44 118-30 196 12 66 48 104 36 178-8 50-30 182-30 182" />
      </g>
    </svg>

    <!-- Ortsnamen ohne Mitglied, zurückhaltend -->
    <span
      v-for="place in mapPlaces"
      :key="place.name"
      class="pointer-events-none absolute -translate-x-1/2 text-caption font-medium text-ink-muted/70"
      :style="{ left: `${place.x}%`, top: `${place.y}%` }"
      >{{ place.name }}</span
    >

    <!-- Marker: nur Gesichter, der Ortsname hängt am Pin -->
    <span
      v-for="pin in pins"
      :key="pin.memberId"
      class="absolute -translate-x-1/2 -translate-y-1/2"
      :style="{ left: `${pin.x}%`, top: `${pin.y}%` }"
    >
      <span class="block drop-shadow-[0_4px_10px_rgba(28,26,24,0.18)]">
        <Avatar :member="byId(pin.memberId)" :size="40" ring="surface" />
      </span>
      <span
        class="pointer-events-none absolute top-[calc(100%+5px)] left-1/2 -translate-x-1/2 text-caption font-medium whitespace-nowrap text-ink-muted"
        >{{ byId(pin.memberId).city }}</span
      >
    </span>

    <!-- Cluster -->
    <span
      class="absolute flex size-[44px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-pill bg-accent-soft text-body font-semibold tabular-nums text-on-accent-soft drop-shadow-[0_4px_10px_rgba(28,26,24,0.18)]"
      :style="{ left: '40%', top: '58%', boxShadow: '0 0 0 2px var(--color-surface-lowest)' }"
      >12</span
    >

    <!-- Eigener Marker -->
    <span class="absolute -translate-x-1/2 -translate-y-1/2" style="left: 33%; top: 67%">
      <span class="block drop-shadow-[0_4px_10px_rgba(28,26,24,0.18)]">
        <Avatar :member="me" :size="40" ring="accent" />
      </span>
      <span
        class="pointer-events-none absolute top-[calc(100%+7px)] left-1/2 -translate-x-1/2 text-caption font-medium whitespace-nowrap text-ink-muted"
        >{{ me.city }}</span
      >
    </span>

    <!-- Filterleiste -->
    <div class="absolute inset-x-0 top-0 z-10 pt-[58px]">
      <div class="flex gap-sm overflow-x-auto px-[20px] pb-sm [scrollbar-width:none]">
        <Chip v-for="filter in filters" :key="filter" floating :selected="filter === 'Alle'">{{ filter }}</Chip>
      </div>
    </div>

    <!-- Auf eigenen Ort zentrieren -->
    <button
      type="button"
      class="absolute right-md z-10 flex size-11 items-center justify-center rounded-pill bg-surface-lowest text-ink-muted shadow-chrome"
      :class="tabBar === 'schwebend' ? 'bottom-[104px]' : 'bottom-[112px]'"
      aria-label="Auf meinen Ort zentrieren"
    >
      <Icon name="locate" :size="22" />
    </button>

    <TabBar :variant="tabBar" active="karte" unread />
  </div>
</template>
