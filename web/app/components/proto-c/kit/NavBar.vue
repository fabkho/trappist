<script setup lang="ts">
import Icon from '~/components/proto/Icon.vue'
import { useVariantClasses } from '../variants'
import Bow from './Bow.vue'

/**
 * docs/DESIGN.md §5. `large` is the root-tab large title; without it the title
 * sits inline next to the back chevron. The `trailing` slot takes one action.
 */
withDefaults(
  defineProps<{
    title: string
    large?: boolean
    back?: boolean
    /** Second line under a large title, e.g. "Schritt 5 von 8". */
    sub?: string
    /** Draw the bow above the title where the variant allows it. */
    bow?: boolean
    /** The bow is a signature moment (V3 shows it only then). */
    signature?: boolean
  }>(),
  { large: true, back: false, bow: false, signature: false },
)

const { heading, prose } = useVariantClasses()
</script>

<template>
  <header v-if="large" class="px-[20px] pt-[70px]">
    <div v-if="back" class="-ml-[10px] mb-xs flex h-11 w-11 items-center text-ink">
      <Icon name="chevronLeft" :size="24" />
    </div>
    <Bow v-if="bow" :signature="signature" :size="30" class="mb-[2px]" />
    <h1 class="text-display font-medium tracking-display text-ink" :class="heading">{{ title }}</h1>
    <p v-if="sub" class="mt-sm text-body text-ink-muted" :class="prose">{{ sub }}</p>
  </header>

  <header v-else class="flex h-[54px] items-center px-[20px] pt-[54px] pb-sm">
    <span v-if="back" class="-ml-[10px] flex h-11 w-11 items-center text-ink"
      ><Icon name="chevronLeft" :size="24"
    /></span>
    <h2 class="flex-1 truncate text-center text-heading font-semibold text-ink" :class="heading">{{ title }}</h2>
    <span class="flex h-11 w-11 items-center justify-end text-ink"><slot name="trailing" /></span>
  </header>
</template>
