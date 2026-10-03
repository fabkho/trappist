<script setup lang="ts">
// A group of rows like Einstellungen (Orga variant C "Liste", docs/DESIGN.md
// §6): the quiet section label with a trailing count, one white card whose rows
// are split by a `surfaceLow` band, an optional note under it. `bare` drops the
// card for content that brings its own (the month view, an empty line).
defineProps<{ label?: string; count?: number | string; note?: string; bare?: boolean; labelId?: string }>()
</script>

<template>
  <section class="flex flex-col gap-sm" :aria-labelledby="label && labelId ? labelId : undefined">
    <div v-if="label || $slots.head" class="flex items-center gap-sm px-xs">
      <p :id="labelId" class="min-w-0 flex-1 text-caption font-semibold text-ink-muted">{{ label }}</p>
      <slot name="head">
        <span v-if="count !== undefined" class="shrink-0 text-caption text-ink-faint tabular-nums" data-testid="orga.groupCount">{{ count }}</span>
      </slot>
    </div>

    <slot v-if="bare" />
    <AppCard v-else flush class="flex flex-col divide-y divide-surface-low overflow-hidden">
      <slot />
    </AppCard>

    <p v-if="note || $slots.note" class="px-xs text-caption text-ink-faint">
      <slot name="note">{{ note }}</slot>
    </p>
  </section>
</template>
