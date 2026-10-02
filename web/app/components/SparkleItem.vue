<script setup lang="ts">
// One line of a `SparkleList`, led by the flyer's ✦ (docs/DESIGN.md §6). The
// mark is centred in the first line box rather than nudged by hand, so it
// stays put when the text wraps or the member scales her type up.
//
// `compact` is the `label` size, for a list inside a half-width tile (the
// genres beside "Nicht meins"), where `body` would wrap every second word.
withDefaults(defineProps<{ compact?: boolean }>(), { compact: false })
</script>

<template>
  <li class="flex items-start gap-sm text-ink" :class="compact ? 'text-label' : 'text-body'">
    <span
      class="flex shrink-0 items-center text-accent"
      :class="compact ? 'h-(--text-label--line-height)' : 'h-lg'"
    >
      <SparkleMark />
    </span>
    <span class="min-w-0 flex-1"><slot /></span>
  </li>
</template>
