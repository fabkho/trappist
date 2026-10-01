<script setup lang="ts">
// Die senkrechten Nadelstreifen vom Rand der Messe-Karte. Sparsam eingesetzt:
// immer als schmales Band an einer Kante, nie als Fläche hinter Text, und nach
// unten ausgeblendet, damit darunterliegender Text ruhig bleibt.
withDefaults(defineProps<{ height?: number; fade?: boolean }>(), { height: 26, fade: true })

const fadeMask = 'linear-gradient(to bottom, rgb(0 0 0 / 0.85) 0%, rgb(0 0 0 / 0.5) 45%, transparent 100%)'
</script>

<template>
  <span
    class="pointer-events-none absolute inset-x-0 top-0 block"
    :style="{
      height: `${height}px`,
      backgroundImage:
        'repeating-linear-gradient(90deg, var(--color-accent-soft) 0 4px, transparent 4px 13px)',
      maskImage: fade ? fadeMask : undefined,
      WebkitMaskImage: fade ? fadeMask : undefined,
    }"
  />
</template>
