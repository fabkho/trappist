<script setup lang="ts">
import { useMotifs } from '../variants'

/**
 * Section mark. V1: plain uppercase label in inkFaint. V2/V3: the same label in
 * the accent, flanked by hairlines — the "—— BISHERIGE VERLAGSPARTNER ——" line
 * of the flyer.
 */
withDefaults(defineProps<{ center?: boolean }>(), { center: false })

const motifs = useMotifs()
</script>

<template>
  <p
    v-if="!motifs.ruledOverlines"
    class="text-overline font-semibold tracking-overline text-ink-faint uppercase"
    :class="center ? 'text-center' : ''"
  >
    <slot />
  </p>

  <div v-else class="flex items-center gap-[10px]">
    <span class="h-px shrink-0 bg-outline" :class="center ? 'flex-1' : 'w-[14px]'" />
    <span class="text-overline font-semibold tracking-[1.6px] whitespace-nowrap text-accent uppercase">
      <slot />
    </span>
    <span class="h-px flex-1 bg-outline" />
  </div>
</template>
