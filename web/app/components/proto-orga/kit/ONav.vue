<script setup lang="ts">
import OIcon from './OIcon.vue'

/**
 * `ShellNavBar` without router links: the large Lora title on a root screen, the
 * inline title with a back chevron on a pushed one (docs/DESIGN.md §5). The
 * `action` slot holds one quiet action on the right (Bearbeiten, a plus).
 */
defineProps<{ title: string; back?: boolean; sub?: string }>()
</script>

<template>
  <header v-if="!back" class="flex items-end gap-sm pb-md">
    <div class="min-w-0 flex-1">
      <h1 class="font-serif text-display font-medium tracking-display text-ink italic">{{ title }}</h1>
      <p v-if="sub" class="mt-xs text-label text-ink-muted">{{ sub }}</p>
    </div>
    <slot name="action" />
  </header>

  <header v-else class="relative -mt-sm flex min-h-(--size-touch) items-center pb-md">
    <span class="-ml-sm flex size-(--size-touch) items-center justify-center text-ink"><OIcon name="chevronLeft" /></span>
    <h1 class="absolute inset-x-(--size-touch) truncate text-center font-serif text-heading font-medium text-ink italic">
      {{ title }}
    </h1>
    <span class="ml-auto flex items-center"><slot name="action" /></span>
  </header>
</template>
