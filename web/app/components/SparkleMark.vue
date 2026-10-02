<script setup lang="ts">
// The four-pointed sparkle that leads every list on the flyer. Concave flanks,
// so it stays drawn rather than reading as a plus.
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
