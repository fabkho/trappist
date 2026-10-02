<script setup lang="ts">
// AppButton's busy spinner, with the prototype's speed applied.
withDefaults(defineProps<{ size?: number }>(), { size: 20 })
</script>

<template>
  <svg :width="size" :height="size" viewBox="0 0 20 20" fill="none" aria-hidden="true" class="pw-spin">
    <circle cx="10" cy="10" r="8" stroke="currentColor" stroke-opacity="0.3" stroke-width="2" />
    <path d="M18 10a8 8 0 0 0-8-8" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
  </svg>
</template>
