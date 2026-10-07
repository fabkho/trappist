<script setup lang="ts">
import { encode } from 'uqr'

// A real, scannable QR code of the invite link (`inviteLink(code, origin)`),
// drawn as one inline SVG path in `ink` on white with a quiet zone of two
// modules. `uqr` does the encoding; the drawing is ours so it takes the palette.
// `data-payload` carries what it encodes, for a test or a native port to check.
const props = defineProps<{ value: string; label: string }>()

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
    class="block aspect-square w-full"
    :viewBox="`-2 -2 ${qr.size + 4} ${qr.size + 4}`"
    shape-rendering="crispEdges"
    role="img"
    :aria-label="label"
    :data-payload="value"
    :data-modules="qr.size"
    data-testid="invite.qr"
  >
    <rect x="-2" y="-2" :width="qr.size + 4" :height="qr.size + 4" class="fill-surface-raised" />
    <path :d="path" class="fill-ink" data-testid="invite.qrPath" />
  </svg>
</template>
