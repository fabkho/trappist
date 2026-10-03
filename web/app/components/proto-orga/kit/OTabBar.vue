<script setup lang="ts">
import OIcon from './OIcon.vue'
import { OPEN_REPORTS } from '../-data'
import { useTab } from '../-variant'

/**
 * `ShellTabBar` with a fourth item for admins (docs/DESIGN.md §5: floating pill,
 * the one translucent surface). A member's bar keeps its three items; Nina's gets
 * the Orga tab, with the accent dot while a report is open, like Inbox's.
 */
const props = withDefaults(
  defineProps<{ active: 'karte' | 'inbox' | 'profil' | 'orga'; admin?: boolean; label?: string; inline?: boolean; dot?: boolean }>(),
  { admin: true, inline: false, dot: true },
)

const tab = useTab()

const items = computed(() => [
  { key: 'karte', icon: 'map', label: 'Karte', dot: false },
  { key: 'inbox', icon: 'inbox', label: 'Inbox', dot: true },
  { key: 'profil', icon: 'person', label: 'Profil', dot: false },
  ...(props.admin ? [{ key: 'orga', icon: 'orga', label: props.label ?? tab.value.label, dot: props.dot && OPEN_REPORTS.length > 0 }] : []),
] as const)
</script>

<template>
  <nav
    aria-label="Hauptnavigation"
    class="z-20 mx-auto flex h-(--size-row-min) max-w-(--size-max-content) items-center rounded-pill bg-surface-lowest/92 shadow-chrome backdrop-blur-md"
    :class="inline ? 'relative w-full' : 'o-tab-bar absolute inset-x-md'"
  >
    <span
      v-for="item in items"
      :key="item.key"
      class="flex min-h-(--size-touch) flex-1 flex-col items-center justify-center gap-xs rounded-pill"
      :class="item.key === active ? 'text-accent' : 'text-ink-faint'"
      :aria-current="item.key === active ? 'page' : undefined"
    >
      <span class="relative">
        <OIcon :name="item.icon" :stroke="item.key === active ? 1.8 : 1.5" />
        <span v-if="item.dot" class="absolute -top-xs -right-xs size-sm rounded-pill bg-accent ring-2 ring-surface-lowest" />
      </span>
      <span class="text-overline font-semibold tracking-overline uppercase">{{ item.label }}</span>
    </span>
  </nav>
</template>

<style>
.o-tab-bar {
  bottom: calc(var(--o-safe-bottom) + var(--spacing-md));
}
</style>
