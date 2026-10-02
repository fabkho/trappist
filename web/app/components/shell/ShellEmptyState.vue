<script setup lang="ts">
// docs/DESIGN.md §6: a 48 line icon, a heading line, one body sentence,
// optionally one primary action. Never more.
defineProps<{ icon: 'map' | 'inbox' | 'person' | 'book' | 'lock'; title: string; text: string }>()
</script>

<template>
  <div class="flex flex-col items-center gap-sm px-md py-xl text-center">
    <span class="text-ink-faint"><ShellIcon :name="icon" size="xl" :stroke="1.3" /></span>
    <h2 class="mt-xs font-serif text-heading font-medium text-ink italic">{{ title }}</h2>
    <p class="text-body text-balance text-ink-muted">{{ text }}</p>
    <div class="mt-sm"><slot /></div>
  </div>
</template>
