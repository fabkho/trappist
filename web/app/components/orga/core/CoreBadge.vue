<script setup lang="ts">
// A small word on a member's row (Gastgeberin, Orga, gesperrt, unvollständig):
// `caption` on a pill. `accent` for the one that wants attention, `error` for a
// ban, `quiet` for the rest. Never the only signal: the word is the badge.
withDefaults(defineProps<{ tone?: 'quiet' | 'accent' | 'error' }>(), { tone: 'quiet' })
</script>

<template>
  <span
    class="inline-flex shrink-0 items-center rounded-pill px-sm text-caption font-medium whitespace-nowrap"
    :class="{
      'bg-surface-low text-ink-muted': tone === 'quiet',
      'bg-accent-soft text-on-accent-soft': tone === 'accent',
      'bg-error-soft text-error': tone === 'error',
    }"
  >
    <slot />
  </span>
</template>
