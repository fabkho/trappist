<script setup lang="ts">
// A small state word in a pill (aktiv, aufgebraucht, beendet …). docs/DESIGN.md
// allows no coloured badges beyond unread and error: what is alive gets
// `accentSoft`, everything that has ended the quiet `surfaceLow`.
withDefaults(defineProps<{ tone?: 'live' | 'ended' }>(), { tone: 'ended' })
</script>

<template>
  <span
    class="inline-flex shrink-0 items-center rounded-pill px-sm py-xs text-caption leading-none font-medium whitespace-nowrap"
    :class="tone === 'live' ? 'bg-accent-soft text-on-accent-soft' : 'bg-surface-low text-ink-muted'"
  >
    <slot />
  </span>
</template>
