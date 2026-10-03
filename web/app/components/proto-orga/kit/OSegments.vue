<script setup lang="ts">
import { OPEN_REPORTS } from '../-data'
import type { SegmentKey } from '../-variant'

/**
 * Variant B's spine: the sections of the Orga tab as a strip of text tabs under
 * the large title. The active one in `ink` on a white pill; Meldungen carries the
 * accent count while reports are open (the one badge colour, unread/attention).
 * Scrolls sideways when the five do not fit.
 */
const props = defineProps<{ active: SegmentKey; noReports?: boolean }>()

// The active section is always in view: the strip starts scrolled to it.
const strip = ref<HTMLElement>()
onMounted(() => {
  const el = strip.value?.querySelector<HTMLElement>('[aria-current]')
  if (strip.value && el && props.active !== 'uebersicht') {
    strip.value.scrollLeft = el.offsetLeft - (strip.value.clientWidth - el.offsetWidth) / 2
  }
})

const items: { key: SegmentKey; label: string; count?: number }[] = [
  { key: 'uebersicht', label: 'Übersicht' },
  { key: 'mitglieder', label: 'Mitglieder' },
  { key: 'einladungen', label: 'Einladungen' },
  { key: 'wochenenden', label: 'Wochenenden' },
  { key: 'meldungen', label: 'Meldungen', count: OPEN_REPORTS.length },
]
</script>

<template>
  <nav ref="strip" class="o-scroll -mx-screen mb-lg overflow-x-auto px-screen" aria-label="Bereiche">
    <div class="w-max pr-screen">
      <div class="flex w-max gap-xs rounded-pill bg-surface-low p-xs">
        <span
          v-for="item in items"
          :key="item.key"
          class="flex h-(--size-touch) items-center gap-xs rounded-pill px-md text-label font-medium whitespace-nowrap"
          :class="item.key === active ? 'bg-surface-lowest text-ink shadow-card' : 'text-ink-muted'"
          :aria-current="item.key === active ? 'page' : undefined"
        >
          {{ item.label }}
          <span
            v-if="item.count && !noReports"
            class="flex h-lg min-w-lg items-center justify-center rounded-pill bg-accent px-xs text-overline font-semibold text-on-accent tabular-nums"
          >{{ item.count }}</span>
        </span>
      </div>
    </div>
  </nav>
</template>
