<script setup lang="ts">
// A group of rows as in Einstellungen (layout C, docs/design-sketches/orga): the
// mono eyebrow with an optional count on the right, one row group (a quiet fill
// with a hairline edge; the rows draw their inset hairlines), the caption under
// it.
// `bare` drops the group for content that brings its own (the month view, an
// empty line).
defineProps<{ label?: string; count?: number | string; note?: string; bare?: boolean; labelId?: string }>()
</script>

<template>
  <section class="flex flex-col" :aria-labelledby="label && labelId ? labelId : undefined">
    <div v-if="label || $slots.head" class="mb-sm flex items-center gap-sm">
      <p :id="labelId" class="eyebrow min-w-0 flex-1">{{ label }}</p>
      <slot name="head">
        <span v-if="count !== undefined" class="eyebrow shrink-0 tabular-nums" data-testid="orga.groupCount">{{ count }}</span>
      </slot>
    </div>

    <slot v-if="bare" />
    <div v-else class="orga-rows overflow-hidden rounded-md bg-fill edge-faint">
      <slot />
    </div>

    <p v-if="note || $slots.note" class="mt-sm text-caption text-ink-muted">
      <slot name="note">{{ note }}</slot>
    </p>
  </section>
</template>
