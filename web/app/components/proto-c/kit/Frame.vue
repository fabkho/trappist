<script setup lang="ts">
import { computed, toRef } from 'vue'
import type { Variant } from '../variants'
import { provideVariant, variantStyle } from '../variants'
import StatusBar from './StatusBar.vue'

/**
 * One iPhone-sized window (393 × 852) with the device chrome around it, and the
 * single place a variant enters the tree: the palette and fonts land as CSS
 * variables on the screen element, the variant itself is provided so every
 * component below can read it with `useVariant()`.
 *
 * Because it is provided *per frame*, the comparison view can show the same
 * screen in V1, V2 and V3 next to each other on one page.
 */
const props = defineProps<{
  variant: Variant
  /** Screen name, e.g. "Anmelden". */
  label?: string
  /** The state shown, e.g. "Fehler". */
  caption?: string
}>()

provideVariant(toRef(props, 'variant'))

const style = computed(() => variantStyle(props.variant))
</script>

<template>
  <figure class="m-0 flex shrink-0 flex-col gap-2">
    <figcaption v-if="label" class="flex items-baseline gap-2 pl-2">
      <span class="font-sans text-[13px] font-semibold text-neutral-800">{{ label }}</span>
      <span v-if="caption" class="font-sans text-[12px] text-neutral-500">{{ caption }}</span>
    </figcaption>

    <div class="rounded-[54px] bg-[#17120F] p-[10px] shadow-[0_18px_44px_rgba(23,18,15,0.22)]">
      <!-- Everything inside inherits this element's theme variables. -->
      <div
        :style="style"
        :data-variant="variant.key"
        class="relative h-[852px] w-[393px] overflow-hidden rounded-[44px] bg-surface font-sans text-ink"
      >
        <slot />

        <StatusBar />
        <div
          class="pointer-events-none absolute top-[11px] left-1/2 z-30 h-[33px] w-[120px] -translate-x-1/2 rounded-full bg-[#17120F]"
        />
        <div
          class="pointer-events-none absolute bottom-[8px] left-1/2 z-30 h-[5px] w-[136px] -translate-x-1/2 rounded-full bg-ink/25"
        />
      </div>
    </div>
  </figure>
</template>
