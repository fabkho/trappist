<script setup lang="ts">
import BowMark from '~/components/proto/Bow.vue'
import { useMotifs } from '../variants'

/**
 * The flyer's little bow. V1 never shows it. V2 shows it wherever a screen asks.
 * V3 shows it only where the screen marks the place as a signature moment —
 * the sign-in screen and the wizard's done screen — so write `<Bow signature />`
 * there and plain `<Bow />` everywhere else.
 */
withDefaults(defineProps<{ signature?: boolean; size?: number }>(), { signature: false, size: 30 })

const motifs = useMotifs()
</script>

<template>
  <BowMark
    v-if="motifs.bow === 'always' || (motifs.bow === 'signature' && signature)"
    :size="size"
    class="block"
  />
</template>
