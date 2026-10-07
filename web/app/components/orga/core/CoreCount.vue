<script setup lang="ts">
// A count at the end of a row (Einstellungen's trailing value, in mono). `badge`
// is the accent disc for what wants attention (open reports), the one badge colour.
defineProps<{ badge?: boolean }>()
</script>

<template>
  <span
    v-if="badge"
    class="flex h-(--spacing-lg) min-w-(--spacing-lg) shrink-0 items-center justify-center rounded-pill bg-accent px-xs figures text-caption text-on-accent"
  >
    <slot />
  </span>
  <span v-else class="shrink-0 figures text-caption text-ink-muted"><slot /></span>
</template>
