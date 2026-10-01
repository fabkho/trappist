<script setup lang="ts">
import Pinstripes from '~/components/proto/Pinstripes.vue'
import { useVariantClasses } from '../../variants'

// The shared bone of the three auth screens: one column, generous air above and
// below, and — in Briefpapier only — the flyer's pinstripe band at the top edge
// of the paper. `align="top"` is for the screen a sheet is laid over, so nothing
// disappears behind it.
withDefaults(defineProps<{ align?: 'center' | 'top' }>(), { align: 'center' })

const { motifs } = useVariantClasses()
</script>

<template>
  <div class="relative flex h-full flex-col overflow-hidden bg-surface">
    <Pinstripes v-if="motifs.pinstripes" :height="34" />
    <div
      class="relative flex flex-1 flex-col gap-xl px-[20px] pb-[40px]"
      :class="
        align === 'top' ? 'justify-start pt-[108px]' : 'justify-center pt-[72px]'
      "
    >
      <slot />
    </div>
  </div>
</template>
