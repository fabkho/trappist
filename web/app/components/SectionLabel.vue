<script setup lang="ts">
// The mark above a part of a screen — Gespräche, Top 3, Konto (docs/DESIGN.md
// §6). It only names what follows, so it stays quiet: sentence case, no rules,
// no uppercase. The ruled, tracked label is reserved for form questions
// (`FieldLabel`).
defineProps<{ center?: boolean }>()
</script>

<template>
  <p class="text-caption font-semibold text-ink-muted" :class="center ? 'text-center' : ''">
    <slot />
  </p>
</template>
