<script lang="ts">
/**
 * The few marks layout C needs that Libellus' own icon set (CIcon) has no twin for, drawn on the
 * same 24-unit grid with the same hairline round strokes and `currentColor`: Einstellungen's
 * rows, the edit sections and the Orga's. Decorative — the row around it carries the label.
 * CIcon stays untouched (it is the shared kit); this is the appendix beside it.
 */
export type CGlyphName =
  | 'bell'
  | 'heart'
  | 'eye'
  | 'download'
  | 'doc'
  | 'book'
  | 'shield'
  | 'star'
  | 'cake'
  | 'ticket'
  | 'history'
  | 'userPlus'
  | 'quote'
</script>

<script setup lang="ts">
withDefaults(defineProps<{ name: CGlyphName; size?: number; bold?: boolean }>(), { size: 22, bold: false })
</script>

<template>
  <svg
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    class="shrink-0"
    :style="{ strokeWidth: bold ? 'var(--stroke-icon-bold)' : 'var(--stroke-icon)' }"
  >
    <!-- Push: a bell with its clapper. -->
    <template v-if="name === 'bell'">
      <path d="M6.5 17.5v-5a5.5 5.5 0 0 1 11 0v5l1.5 2H5z" />
      <path d="M10.2 19.5a1.9 1.9 0 0 0 3.6 0" />
    </template>
    <!-- A request: somebody reaching out. -->
    <template v-else-if="name === 'heart'">
      <path d="M12 19.5s-7.5-4.3-7.5-9A3.9 3.9 0 0 1 12 8.2a3.9 3.9 0 0 1 7.5 2.3c0 4.7-7.5 9-7.5 9z" />
    </template>
    <template v-else-if="name === 'eye'">
      <path d="M4 12.5s3.2-5 8-5 8 5 8 5-3.2 5-8 5-8-5-8-5z" />
      <circle cx="12" cy="12.5" r="2.2" />
    </template>
    <!-- The export: a file coming down to the device. -->
    <template v-else-if="name === 'download'">
      <path d="M12 4v10M8.2 10.5 12 14.3l3.8-3.8" />
      <path d="M4.8 16v2.5a1.5 1.5 0 0 0 1.5 1.5h11.4a1.5 1.5 0 0 0 1.5-1.5V16" />
    </template>
    <!-- Nutzungsbedingungen: a sheet with its lines and a folded corner. -->
    <template v-else-if="name === 'doc'">
      <path d="M6 4.5h7l5 5v10a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-14a1 1 0 0 1 1-1z" />
      <path d="M13 4.5v5h5M8.5 14h7M8.5 17h4.5" />
    </template>
    <!-- Impressum: a closed book, as Libellus draws its covers. -->
    <template v-else-if="name === 'book'">
      <path d="M6 4.5h11a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H6.8A1.8 1.8 0 0 1 5 17.7V5.6A1.1 1.1 0 0 1 6 4.5z" />
      <path d="M5 17h13" />
    </template>
    <!-- Blocked members, the safety mark: a shield. -->
    <template v-else-if="name === 'shield'">
      <path d="M12 4 5.5 6.3v5.4c0 4 2.7 6.9 6.5 8.3 3.8-1.4 6.5-4.3 6.5-8.3V6.3z" />
    </template>
    <!-- The Top 3: a star, drawn like Libellus' rating star. -->
    <template v-else-if="name === 'star'">
      <path d="m12 4.4 2.4 4.9 5.4.8-3.9 3.8.9 5.4-4.8-2.6-4.8 2.6.9-5.4L4.2 10l5.4-.8z" />
    </template>
    <!-- A birthday: a cake with its one candle. -->
    <template v-else-if="name === 'cake'">
      <path d="M4.8 19.5h14.4v-4.2c-1.4 0-1.4 1-2.9 1s-1.4-1-2.9-1-1.4 1-2.8 1-1.4-1-2.9-1-1.4 1-2.9 1z" />
      <path d="M6.5 15.3v-2.1a1.5 1.5 0 0 1 1.5-1.5h8a1.5 1.5 0 0 1 1.5 1.5v2.1M12 11.7V8.4" />
      <path d="M12 5.6a1 1 0 0 1-1 1 1 1 0 0 1 1 1 1 1 0 0 1 1-1 1 1 0 0 1-1-1z" />
    </template>
    <!-- An invite code: a ticket with its stub. -->
    <template v-else-if="name === 'ticket'">
      <path d="M4.5 8.2A1.2 1.2 0 0 1 5.7 7h12.6a1.2 1.2 0 0 1 1.2 1.2v2a2 2 0 0 0 0 3.6v2A1.2 1.2 0 0 1 18.3 17H5.7a1.2 1.2 0 0 1-1.2-1.2v-2a2 2 0 0 0 0-3.6z" />
      <path d="M13 7.6v1.8M13 11.1v1.8M13 14.6v1.8" />
    </template>
    <!-- The log: a clock turning back. -->
    <template v-else-if="name === 'history'">
      <path d="M4.6 12a7.4 7.4 0 1 0 2.2-5.3" />
      <path d="M4.5 4.6v3.9h3.9M12 8.2V12l2.8 1.7" />
    </template>
    <!-- New this week: a member with a plus. -->
    <template v-else-if="name === 'userPlus'">
      <circle cx="10" cy="8.6" r="3.4" />
      <path d="M3.8 19.8c0-3.4 2.8-5.6 6.2-5.6 1 0 2 .2 2.8.6" />
      <path d="M17.2 14.4v5.4M14.5 17.1h5.4" />
    </template>
    <!-- Her own words: the serif quotation mark, drawn. -->
    <template v-else-if="name === 'quote'">
      <path d="M9.4 6.5C6.9 7.8 5.5 9.9 5.5 12.6v4.9h5V12H8.1c0-1.9.7-3.3 2.3-4.2zM18.4 6.5c-2.5 1.3-3.9 3.4-3.9 6.1v4.9h5V12h-2.4c0-1.9.7-3.3 2.3-4.2z" />
    </template>
  </svg>
</template>
