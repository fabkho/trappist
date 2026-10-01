<script setup lang="ts">
import { useVariantClasses } from '../variants'

/**
 * Resting surface for grouped content (docs/DESIGN.md §4): hairline plus a soft
 * shadow, or the flyer's dashed outline in V2. `flush` drops the inner padding
 * for list rows that bring their own.
 */
withDefaults(defineProps<{ flush?: boolean }>(), { flush: false })

const { card } = useVariantClasses()
</script>

<template>
  <div :class="[card, flush ? '' : 'p-card']">
    <slot />
  </div>
</template>
