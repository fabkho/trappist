<script setup lang="ts">
// A group of rows as in Einstellungen (layout C, docs/design-sketches/orga): the
// mono eyebrow with an optional count on the right, one row group (a quiet fill
// with a hairline edge; the rows draw their inset hairlines), and the caption
// under it.
defineProps<{ label?: string; count?: number | string; note?: string }>()
</script>

<template>
  <section class="flex flex-col">
    <div v-if="label || $slots.head" class="mb-sm flex items-center gap-sm">
      <p class="eyebrow min-w-0 flex-1">{{ label }}</p>
      <slot name="head">
        <span v-if="count !== undefined" class="eyebrow shrink-0 tabular-nums">{{ count }}</span>
      </slot>
    </div>
    <div class="orga-rows overflow-hidden rounded-md bg-fill edge-faint">
      <slot />
    </div>
    <p v-if="note || $slots.note" class="mt-sm text-caption text-ink-muted"><slot name="note">{{ note }}</slot></p>
  </section>
</template>
