<script setup lang="ts">
// A small state word (aktiv, aufgebraucht, beendet …) as a mono mark (layout C,
// docs/design-sketches/orga): what is alive on `accentSoft` in the accent ink,
// everything that has ended in a quiet hairline ring.
withDefaults(defineProps<{ tone?: 'live' | 'ended' }>(), { tone: 'ended' })
</script>

<template>
  <span
    class="inline-flex shrink-0 items-center rounded-pill px-sm py-xxs badge figures text-meta whitespace-nowrap uppercase"
    :class="tone === 'live' ? 'bg-accent-soft text-accent-ink' : 'text-ink-muted edge'"
  >
    <slot />
  </span>
</template>

<style scoped>
/* The eyebrow's spacing on the mono word. */
.badge {
  letter-spacing: var(--text-eyebrow--letter-spacing);
}
</style>
