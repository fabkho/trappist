<script setup lang="ts">
// A small word on a row (Gastgeberin, Orga, gesperrt, unvollständig, aktiv,
// aufgebraucht, beendet …): a mono mark (layout C, docs/design-sketches/orga).
// `accent` is what is alive or wants attention, `error` a ban, `quiet` (a
// hairline ring) is the rest, everything that has ended. Never the only signal:
// the word is the badge.
withDefaults(defineProps<{ tone?: 'quiet' | 'accent' | 'error' }>(), { tone: 'quiet' })
</script>

<template>
  <span
    class="inline-flex shrink-0 items-center rounded-pill px-sm py-xxs badge figures text-meta whitespace-nowrap uppercase"
    :class="{
      'text-ink-muted edge': tone === 'quiet',
      'bg-accent-soft text-accent-ink': tone === 'accent',
      'bg-error-soft text-error': tone === 'error',
    }"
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
