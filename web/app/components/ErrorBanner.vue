<script setup lang="ts">
// A sentence that belongs to the whole form, not to one field: the request that
// failed, the config that is missing. Sits above the form so the field, the
// sentence and the button are legible at once (docs/DESIGN.md §6).
</script>

<template>
  <p class="rounded-md bg-error-soft px-md py-sm text-center text-caption text-ink" role="alert">
    <slot />
  </p>
</template>
