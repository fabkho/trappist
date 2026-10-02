<script setup lang="ts">
// Primary action of docs/DESIGN.md §6: accent fill, pill, full width in forms.
// `busy` both shows the spinner and blocks the second tap, so no screen can
// send two codes by being tapped twice.
defineProps<{ busy?: boolean }>()
</script>

<template>
  <button
    type="submit"
    :disabled="busy"
    :aria-busy="busy"
    class="flex h-(--size-button) w-full items-center justify-center rounded-pill bg-accent px-md text-label font-medium text-on-accent"
  >
    <!-- The label is replaced rather than moved: the width must not change. -->
    <span
      v-if="busy"
      class="size-lg animate-spin rounded-pill border-2 border-on-accent/30 border-t-on-accent"
      aria-hidden="true"
    />
    <slot v-else />
  </button>
</template>
