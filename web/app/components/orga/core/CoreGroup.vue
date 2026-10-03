<script setup lang="ts">
// A group of rows in the Einstellungen look (Orga prototype, variant C
// "Liste"): the section label with an optional count on the right, one card
// whose rows are split by a `surfaceLow` band (docs/DESIGN.md §6, Card), and a
// quiet note under it.
defineProps<{ label?: string; count?: number | string; note?: string }>()
</script>

<template>
  <section class="flex flex-col gap-sm">
    <div v-if="label || $slots.head" class="flex items-center gap-sm px-xs">
      <SectionLabel class="min-w-0 flex-1">{{ label }}</SectionLabel>
      <slot name="head">
        <span v-if="count !== undefined" class="shrink-0 text-caption text-ink-faint tabular-nums">{{ count }}</span>
      </slot>
    </div>
    <AppCard flush class="flex flex-col divide-y divide-surface-low overflow-hidden">
      <slot />
    </AppCard>
    <p v-if="note || $slots.note" class="px-xs text-caption text-ink-faint"><slot name="note">{{ note }}</slot></p>
  </section>
</template>
