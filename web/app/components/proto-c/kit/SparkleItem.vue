<script setup lang="ts">
import Sparkle from '~/components/proto/Sparkle.vue'
import { useVariantClasses } from '../variants'

/**
 * One line of a `SparkleList`. V2/V3 lead it with the flyer's ✦; V1 shows the
 * `index` in inkFaint if the list is ordered, and nothing if it is not.
 */
withDefaults(defineProps<{ index?: number }>(), { index: 0 })

const { motifs, prose } = useVariantClasses()
</script>

<template>
  <li class="flex items-start gap-sm text-body text-ink" :class="prose">
    <Sparkle v-if="motifs.sparkle" :size="11" class="mt-[7px] shrink-0 text-accent" />
    <span
      v-else-if="index"
      class="mt-[1px] w-[14px] shrink-0 text-label tabular-nums text-ink-faint"
      >{{ index }}</span
    >
    <span class="min-w-0 flex-1"><slot /></span>
  </li>
</template>
