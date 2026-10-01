<script setup lang="ts">
// Der vierzackige Funke, der auf der Messe-Karte jede Liste anführt.
// Konkave Flanken, damit er zeichnerisch bleibt und nicht wie ein Plus wirkt.
withDefaults(defineProps<{ size?: number }>(), { size: 11 })
</script>

<template>
  <svg :width="size" :height="size" viewBox="0 0 12 12" fill="none" aria-hidden="true">
    <path
      d="M6 0c.5 3.3 2.2 5 5.5 6-3.3 1-5 2.7-5.5 6-.5-3.3-2.2-5-5.5-6 3.3-1 5-2.7 5.5-6Z"
      fill="currentColor"
    />
  </svg>
</template>
