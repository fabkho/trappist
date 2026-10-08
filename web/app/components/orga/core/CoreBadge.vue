<script setup lang="ts">
// A small word on a member's row (Gastgeberin, Orga, gesperrt, unvollständig):
// a mono mark (layout C, docs/design-sketches/orga). `accent` for the one that
// wants attention, `error` for a ban, `quiet` (a hairline ring) for the rest.
// Never the only signal: the word is the badge.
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
