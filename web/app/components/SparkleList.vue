<script setup lang="ts">
// Wrapper for `SparkleItem`s. Keeps the rhythm in one place so a list of books
// and a list of steps sit the same way on every screen.
withDefaults(defineProps<{ gap?: 'sm' | 'md' }>(), { gap: 'sm' })
</script>

<template>
  <ul class="flex list-none flex-col p-0" :class="gap === 'md' ? 'gap-md' : 'gap-sm'">
    <slot />
  </ul>
</template>
