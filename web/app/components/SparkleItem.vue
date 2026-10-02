<script setup lang="ts">
// One line of a `SparkleList`, led by the flyer's ✦ (docs/DESIGN.md §6). The
// mark is centred in the first line box rather than nudged by hand, so it
// stays put when the text wraps or the member scales her type up.
</script>

<template>
  <li class="flex items-start gap-sm text-body text-ink">
    <span class="flex h-lg shrink-0 items-center text-accent">
      <SparkleMark />
    </span>
    <span class="min-w-0 flex-1"><slot /></span>
  </li>
</template>
