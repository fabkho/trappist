<script setup lang="ts">
import { encode } from 'uqr'

/**
 * A real, scannable QR code for the sign-up link, drawn as one SVG path in
 * `ink` on white. `uqr` (unjs, no dependencies, already in the tree through
 * Nuxt's CLI) does the encoding; the drawing is ours so it takes the palette.
 */
const props = withDefaults(defineProps<{ value: string; size?: number }>(), { size: 200 })

const qr = computed(() => encode(props.value, { ecc: 'M', border: 0 }))

const path = computed(() => {
  const parts: string[] = []
  qr.value.data.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) parts.push(`M${x} ${y}h1v1h-1z`)
    }),
  )
  return parts.join('')
})
</script>

<template>
  <svg
    :width="size"
    :height="size"
    :viewBox="`-2 -2 ${qr.size + 4} ${qr.size + 4}`"
    shape-rendering="crispEdges"
    role="img"
    :aria-label="`QR-Code: ${value}`"
  >
    <rect x="-2" y="-2" :width="qr.size + 4" :height="qr.size + 4" fill="var(--color-surface-lowest)" />
    <path :d="path" fill="var(--color-ink)" />
  </svg>
</template>
