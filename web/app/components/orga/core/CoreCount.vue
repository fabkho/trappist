<script setup lang="ts">
// A count at the end of a row (Einstellungen's trailing value). `badge` is the
// accent pill for what wants attention (open reports), the one badge colour.
defineProps<{ badge?: boolean }>()
</script>

<template>
  <span
    v-if="badge"
    class="flex h-(--spacing-lg) min-w-(--spacing-lg) shrink-0 items-center justify-center rounded-pill bg-accent px-xs text-caption font-semibold text-on-accent tabular-nums"
  >
    <slot />
  </span>
  <span v-else class="shrink-0 text-body text-ink-faint tabular-nums"><slot /></span>
</template>
