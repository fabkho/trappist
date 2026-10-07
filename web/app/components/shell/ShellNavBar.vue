<script setup lang="ts">
// docs/DESIGN.md §5: a large serif title on a root tab, an inline title with a
// back chevron on a pushed screen. Opaque; it scrolls away with the page. The
// tabs layout leaves the status bar's room to each page's head (layouts/tabs.vue):
// this bar keeps it for the screens not yet in layout C.
defineProps<{ title: string; backTo?: string; backLabel?: string }>()
</script>

<template>
  <header v-if="!backTo" class="pt-(--safe-area-top) pb-md">
    <h1
      class="font-serif text-display font-medium tracking-display text-ink italic"
      data-testid="shell.title"
    >
      {{ title }}
    </h1>
  </header>

  <header v-else class="relative -mt-sm flex min-h-(--size-touch) items-center pt-(--safe-area-top) pb-md">
    <NuxtLink
      :to="backTo"
      :aria-label="backLabel"
      class="-ml-sm flex size-(--size-touch) items-center justify-center text-ink focus-visible:outline-2 focus-visible:outline-accent"
      data-testid="shell.back"
    >
      <ShellIcon name="chevronLeft" />
    </NuxtLink>
    <h1
      class="absolute inset-x-(--size-touch) truncate text-center font-serif text-heading font-medium text-ink italic"
      data-testid="shell.title"
    >
      {{ title }}
    </h1>
  </header>
</template>
