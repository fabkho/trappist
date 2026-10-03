<script setup lang="ts">
import { useVariant } from '../-variant'

/**
 * A list with its section label — the one primitive whose look is the variant:
 * - A "Kacheln": every row is its own tile, `sm` apart (the Inbox's conversations).
 * - B "Abschnitte": no container; rows sit on the page, a hairline between them
 *   (the profile's "Offen" grouping).
 * - C "Liste": one card, rows split by a `surfaceLow` band (Einstellungen).
 * `ORow` reads the same variant and draws itself to match.
 */
defineProps<{ label?: string; count?: number | string; note?: string }>()

const v = useVariant()
</script>

<template>
  <section class="flex flex-col" :class="v === 'B' ? 'gap-xs' : 'gap-sm'">
    <div v-if="label || $slots.head" class="flex items-center gap-sm" :class="v === 'C' ? 'px-xs' : ''">
      <p class="min-w-0 flex-1 text-caption font-semibold text-ink-muted">{{ label }}</p>
      <slot name="head">
        <span v-if="count !== undefined" class="shrink-0 text-caption text-ink-faint tabular-nums">{{ count }}</span>
      </slot>
    </div>

    <div v-if="v === 'A'" class="flex flex-col gap-sm"><slot /></div>
    <div v-else-if="v === 'B'" class="o-open flex flex-col"><slot /></div>
    <div
      v-else
      class="flex flex-col divide-y divide-surface-low overflow-hidden rounded-lg border-(length:--stroke-hairline) border-outline/50 bg-surface-lowest shadow-card"
    >
      <slot />
    </div>

    <p v-if="note" class="text-caption text-ink-faint" :class="v === 'C' ? 'px-xs' : ''">{{ note }}</p>
  </section>
</template>

<style>
/* B: a hairline between rows, none above the first. */
.o-open > * + * {
  border-top: var(--stroke-hairline) solid color-mix(in srgb, var(--color-outline) 70%, transparent);
}
</style>
